CREATE FUNCTION public.agency_task_order_save(p_id uuid, p_order jsonb, p_positions jsonb, p_requirements jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_id uuid := p_id; v_loc uuid; v_project uuid;
  num CONSTANT text := '^[0-9]+(\.[0-9]+)?$';
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(COALESCE(p_positions, '[]'::jsonb)) <> 'array' OR jsonb_typeof(COALESCE(p_requirements, '[]'::jsonb)) <> 'array'
     OR jsonb_typeof(COALESCE(p_order->'shifts', '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Invalid task order'; END IF;
  IF jsonb_array_length(COALESCE(p_positions, '[]'::jsonb)) > 40 OR jsonb_array_length(COALESCE(p_requirements, '[]'::jsonb)) > 40
     OR jsonb_array_length(COALESCE(p_order->'shifts', '[]'::jsonb)) > 4 THEN RAISE EXCEPTION 'Too many rows'; END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.agency_task_orders (vendor_id, location_id, title, created_by)
    VALUES ((p_order->>'vendor_id')::uuid, (p_order->>'location_id')::uuid, btrim(p_order->>'title'), auth.uid()) RETURNING id, location_id INTO v_id, v_loc;
  ELSE
    SELECT location_id INTO v_loc FROM public.agency_task_orders WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  END IF;
  SELECT project_id INTO v_project FROM public.project_locations WHERE id = v_loc;

  UPDATE public.agency_task_orders SET
    title = btrim(p_order->>'title'),
    start_date = NULLIF(p_order->>'start_date', '')::date, end_date = NULLIF(p_order->>'end_date', '')::date,
    shifts = COALESCE(p_order->'shifts', '[]'::jsonb),
    per_diem_rate = NULLIF(p_order->>'per_diem_rate', '')::numeric,
    lodging = COALESCE(NULLIF(p_order->>'lodging', ''), 'not_included'), lodging_rate = NULLIF(p_order->>'lodging_rate', '')::numeric, lodging_note = NULLIF(btrim(COALESCE(p_order->>'lodging_note', '')), ''),
    mob_demob = COALESCE(NULLIF(p_order->>'mob_demob', ''), 'not_paid'), mob_demob_amount = NULLIF(p_order->>'mob_demob_amount', '')::numeric, mob_demob_note = NULLIF(btrim(COALESCE(p_order->>'mob_demob_note', '')), ''),
    payment_terms = NULLIF(btrim(COALESCE(p_order->>'payment_terms', '')), ''),
    timesheet_cadence = COALESCE(NULLIF(p_order->>'timesheet_cadence', ''), 'weekly'),
    terms_text = NULLIF(btrim(COALESCE(p_order->>'terms_text', '')), '')
  WHERE id = v_id;

  DELETE FROM public.agency_task_order_positions WHERE task_order_id = v_id;
  INSERT INTO public.agency_task_order_positions (task_order_id, label, headcount, agency_rate, ot_multiplier, rate_bracket_id, sort)
  SELECT v_id, btrim(x.value->>'label'), (x.value->>'headcount')::integer, (x.value->>'agency_rate')::numeric,
         COALESCE(NULLIF(x.value->>'ot_multiplier', '')::numeric, 1.5),
         (SELECT b.id FROM public.project_rate_brackets b WHERE b.id = NULLIF(x.value->>'rate_bracket_id', '')::uuid AND b.project_id = v_project),
         x.ordinality::integer
    FROM jsonb_array_elements(COALESCE(p_positions, '[]'::jsonb)) WITH ORDINALITY AS x(value, ordinality);

  DELETE FROM public.agency_requirements WHERE task_order_id = v_id;
  INSERT INTO public.agency_requirements (task_order_id, scope, key, label, sort)
  SELECT v_id, x.value->>'scope', x.value->>'key', btrim(x.value->>'label'), x.ordinality::integer
    FROM jsonb_array_elements(COALESCE(p_requirements, '[]'::jsonb)) WITH ORDINALITY AS x(value, ordinality);
  RETURN v_id;
END $fn$;
REVOKE ALL ON FUNCTION public.agency_task_order_save(uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_task_order_save(uuid, jsonb, jsonb, jsonb) TO authenticated, service_role;