CREATE TABLE public.agency_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  week_start date NOT NULL,
  agency_number text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'declined')),
  statement jsonb NOT NULL, total numeric NOT NULL CHECK (total > 0),
  submitted_by uuid, submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid, decided_at timestamptz, shared_note text,
  vendor_bill_id uuid REFERENCES public.vendor_bills(id)
);
CREATE UNIQUE INDEX agency_invoices_week_live ON public.agency_invoices (task_order_id, week_start) WHERE status <> 'declined';
CREATE INDEX agency_invoices_vendor ON public.agency_invoices (vendor_id, status);
CREATE INDEX agency_invoices_bill ON public.agency_invoices (vendor_bill_id);
GRANT SELECT ON public.agency_invoices TO authenticated;
GRANT ALL ON public.agency_invoices TO service_role;
ALTER TABLE public.agency_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read agency invoices" ON public.agency_invoices FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')) OR (SELECT public.has_role((SELECT auth.uid()), 'accounting')));
CREATE POLICY agency_portal_no_direct_access ON public.agency_invoices AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

-- One week (Monday to Sunday) of one agency task order at the agency rate. Approved hours only; pending shown apart.
CREATE FUNCTION public._agency_week(p_task_order uuid, p_week_start date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE t public.agency_task_orders; snap jsonb; ws date := date_trunc('week', p_week_start::timestamp)::date; we date;
  r record; d record; lines jsonb := '[]'::jsonb; days jsonb; ids uuid[] := '{}'::uuid[];
  tot numeric; pend numeric; reg numeric; ot numeric; worked int; rate numeric; mult numeric; labor numeric; pd numeric; lodg numeric; line_total numeric;
  g_total numeric := 0; g_hours numeric := 0; g_pending numeric := 0;
BEGIN
  we := ws + 6;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT snapshot INTO snap FROM public.agency_task_order_versions WHERE task_order_id = t.id AND version = t.current_version;
  FOR r IN
    SELECT DISTINCT ON (x.personnel_id) x.personnel_id, x.position_label, btrim(p.first_name || ' ' || p.last_name) AS nm
      FROM public.agency_proposals x JOIN public.personnel p ON p.id = x.personnel_id
     WHERE x.task_order_id = t.id AND x.status IN ('approved', 'unassigned')
     ORDER BY x.personnel_id, x.decided_at DESC NULLS LAST
  LOOP
    tot := 0; pend := 0; reg := 0; ot := 0; worked := 0; days := '{}'::jsonb;
    FOR d IN
      SELECT gs::date AS day,
             COALESCE(sum(e.hours) FILTER (WHERE e.status = 'approved'), 0) AS ah,
             COALESCE(sum(e.hours) FILTER (WHERE e.status IS DISTINCT FROM 'approved'), 0) AS ph,
             array_remove(array_agg(e.id) FILTER (WHERE e.status = 'approved'), NULL) AS eids
        FROM generate_series(ws::timestamp, we::timestamp, interval '1 day') gs
        LEFT JOIN public.time_entries e ON e.personnel_id = r.personnel_id AND e.location_id = t.location_id AND e.entry_date = gs::date AND e.voided_at IS NULL
             AND (t.start_date IS NULL OR e.entry_date >= t.start_date) AND (t.end_date IS NULL OR e.entry_date <= t.end_date)
       GROUP BY 1 ORDER BY 1
    LOOP
      days := days || jsonb_build_object(d.day::text, round(d.ah, 2));
      tot := tot + d.ah; pend := pend + d.ph; ids := ids || COALESCE(d.eids, '{}'::uuid[]);
      IF d.ah > 0 THEN worked := worked + 1; END IF;
      IF t.ot_basis = 'daily' THEN reg := reg + least(d.ah, t.ot_after_hours); ot := ot + greatest(d.ah - t.ot_after_hours, 0); END IF;
    END LOOP;
    IF t.ot_basis = 'weekly' THEN reg := least(tot, t.ot_after_hours); ot := tot - reg; ELSIF t.ot_basis = 'none' THEN reg := tot; ot := 0; END IF;
    SELECT (x.value->>'agency_rate')::numeric, (x.value->>'ot_multiplier')::numeric INTO rate, mult
      FROM jsonb_array_elements(COALESCE(snap->'positions', '[]'::jsonb)) x WHERE x.value->>'label' = r.position_label LIMIT 1;
    IF rate IS NULL THEN SELECT agency_rate, ot_multiplier INTO rate, mult FROM public.agency_task_order_positions WHERE task_order_id = t.id AND label = r.position_label LIMIT 1; END IF;
    rate := COALESCE(rate, 0); mult := COALESCE(mult, 1.5);
    labor := round(reg * rate + ot * rate * mult, 2);
    pd := round(worked * COALESCE(t.per_diem_rate, 0), 2);
    lodg := CASE WHEN t.lodging = 'allowance' THEN round(worked * COALESCE(t.lodging_rate, 0), 2) ELSE 0 END;
    line_total := labor + pd + lodg;
    lines := lines || jsonb_build_object('personnel_id', r.personnel_id, 'name', r.nm, 'position', r.position_label, 'rate', rate, 'ot_multiplier', mult, 'days', days,
      'hours', round(tot, 2), 'pending_hours', round(pend, 2), 'regular_hours', round(reg, 2), 'ot_hours', round(ot, 2), 'days_worked', worked,
      'labor', labor, 'per_diem', pd, 'lodging', lodg, 'total', line_total);
    g_total := g_total + line_total; g_hours := g_hours + tot; g_pending := g_pending + pend;
  END LOOP;
  RETURN jsonb_build_object('number', t.number, 'title', t.title, 'week_start', ws, 'week_end', we, 'ot_basis', t.ot_basis, 'ot_after_hours', t.ot_after_hours,
    'lines', (SELECT COALESCE(jsonb_agg(l.value ORDER BY l.value->>'name'), '[]'::jsonb) FROM jsonb_array_elements(lines) l),
    'hours', round(g_hours, 2), 'pending_hours', round(g_pending, 2), 'total', round(g_total, 2), '_ids', to_jsonb(ids));
END $fn$;

-- Agency side: hours per day, check-in status (no punch times), the statement and the week's invoice.
CREATE FUNCTION public.agency_hours_portal(p_task_order uuid, p_week_start date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; w jsonb; today date;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = t.location_id;
  w := public._agency_week(t.id, p_week_start) - '_ids';
  RETURN w || jsonb_build_object(
    'week_over', (w->>'week_end')::date < today,
    'can_invoice', public.agency_role_for(auth.uid()) = 'agency_admin',
    'people', COALESCE((SELECT jsonb_agg(jsonb_build_object('personnel_id', x.personnel_id, 'name', btrim(p.first_name || ' ' || p.last_name), 'position', x.position_label,
        'roster', public._agency_roster_state(t.location_id, x.personnel_id),
        'checkin', (SELECT c.status FROM public.assignment_checkins c WHERE c.location_id = t.location_id AND c.personnel_id = x.personnel_id ORDER BY c.created_at DESC LIMIT 1),
        'arrived_today', EXISTS (SELECT 1 FROM public.assignment_arrivals a WHERE a.location_id = t.location_id AND a.personnel_id = x.personnel_id AND a.work_date = today AND a.arrived_at IS NOT NULL),
        'hours_today', (SELECT COALESCE(sum(e.hours), 0) FROM public.time_entries e WHERE e.personnel_id = x.personnel_id AND e.location_id = t.location_id AND e.entry_date = today AND e.voided_at IS NULL))
        ORDER BY p.last_name, p.first_name)
      FROM public.agency_proposals x JOIN public.personnel p ON p.id = x.personnel_id WHERE x.task_order_id = t.id AND x.status = 'approved'), '[]'::jsonb),
    'invoice', (SELECT jsonb_build_object('id', i.id, 'status', i.status, 'total', i.total, 'agency_number', i.agency_number, 'submitted_at', i.submitted_at, 'decided_at', i.decided_at,
        'shared_note', i.shared_note, 'paid', (SELECT b.status = 'paid' FROM public.vendor_bills b WHERE b.id = i.vendor_bill_id))
      FROM public.agency_invoices i WHERE i.task_order_id = t.id AND i.week_start = (w->>'week_start')::date ORDER BY (i.status <> 'declined') DESC, i.submitted_at DESC LIMIT 1));
END $fn$;

CREATE FUNCTION public.agency_invoice_submit(p_task_order uuid, p_week_start date, p_number text, p_total numeric) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; w jsonb; today date; v_id uuid;
BEGIN
  IF vid IS NULL OR public.agency_role_for(auth.uid()) <> 'agency_admin' THEN RAISE EXCEPTION 'Only the agency admin can submit invoices' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = t.location_id;
  w := public._agency_week(t.id, p_week_start);
  IF (w->>'week_end')::date >= today THEN RAISE EXCEPTION 'This week is not over yet'; END IF;
  IF (w->>'pending_hours')::numeric > 0 THEN RAISE EXCEPTION 'Fairfield Response Group is still approving % hours for this week', w->>'pending_hours'; END IF;
  IF (w->>'total')::numeric <= 0 THEN RAISE EXCEPTION 'There are no approved hours to invoice for this week'; END IF;
  IF p_total IS DISTINCT FROM (w->>'total')::numeric THEN RAISE EXCEPTION 'The approved hours changed. Reload to see the current statement.'; END IF;
  IF EXISTS (SELECT 1 FROM public.agency_invoices WHERE task_order_id = t.id AND week_start = (w->>'week_start')::date AND status <> 'declined') THEN RAISE EXCEPTION 'An invoice for this week was already submitted'; END IF;
  INSERT INTO public.agency_invoices (task_order_id, vendor_id, week_start, agency_number, statement, total, submitted_by)
  VALUES (t.id, vid, (w->>'week_start')::date, NULLIF(left(btrim(COALESCE(p_number, '')), 60), ''), w - '_ids', (w->>'total')::numeric, auth.uid()) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_submitted', 'agency_invoice', v_id, t.number, true,
          jsonb_build_object('vendor_id', vid, 'week_start', w->>'week_start', 'total', w->>'total'));
  PERFORM public._agency_staff_bell(vid, 'Agency invoice to approve: ' || (SELECT name FROM public.vendors WHERE id = vid),
    t.number || ', week of ' || (w->>'week_start') || ': $' || to_char((w->>'total')::numeric, 'FM999,999,990.00') || '.', 'agency_invoice', v_id);
  RETURN jsonb_build_object('id', v_id);
END $fn$;

-- FF side --------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.agency_week_staff(p_task_order uuid, p_week_start date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  RETURN public._agency_week(p_task_order, p_week_start) - '_ids';
END $fn$;

CREATE FUNCTION public.agency_invoices_staff(p_vendor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'task_order_id', i.task_order_id, 'task_order_number', t.number, 'location_name', l.name, 'week_start', i.week_start,
      'agency_number', i.agency_number, 'status', i.status, 'total', i.total, 'statement', i.statement, 'submitted_at', i.submitted_at, 'decided_at', i.decided_at, 'shared_note', i.shared_note,
      'vendor_bill_id', i.vendor_bill_id, 'vendor_bill_number', (SELECT b.number FROM public.vendor_bills b WHERE b.id = i.vendor_bill_id),
      'current_total', CASE WHEN i.status = 'submitted' THEN (public._agency_week(i.task_order_id, i.week_start)->>'total')::numeric END)
      ORDER BY (i.status = 'submitted') DESC, i.week_start DESC, i.submitted_at DESC)
    FROM public.agency_invoices i JOIN public.agency_task_orders t ON t.id = i.task_order_id JOIN public.project_locations l ON l.id = t.location_id
    WHERE i.vendor_id = p_vendor), '[]'::jsonb);
END $fn$;

CREATE FUNCTION public.agency_invoice_decide(p_id uuid, p_approve boolean, p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE i public.agency_invoices; t public.agency_task_orders; w jsonb; v_project uuid; v_bill uuid; v_num text; vname text; pos record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Only an admin can approve agency invoices' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM public.agency_invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR i.status <> 'submitted' THEN RAISE EXCEPTION 'This invoice was already decided'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = i.task_order_id;
  IF NOT p_approve THEN
    IF length(btrim(COALESCE(p_note, ''))) < 2 THEN RAISE EXCEPTION 'Add a note for the agency so they know what to fix'; END IF;
    UPDATE public.agency_invoices SET status = 'declined', decided_by = auth.uid(), decided_at = now(), shared_note = left(btrim(p_note), 500) WHERE id = p_id;
    INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
    VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_declined', 'agency_invoice', p_id, t.number, true, jsonb_build_object('vendor_id', i.vendor_id, 'week_start', i.week_start));
    RETURN jsonb_build_object('status', 'declined');
  END IF;
  w := public._agency_week(i.task_order_id, i.week_start);
  IF (w->>'total')::numeric IS DISTINCT FROM i.total THEN
    RAISE EXCEPTION 'The approved hours changed after this invoice was submitted (now $%). Decline it so the agency can submit again.', w->>'total';
  END IF;
  SELECT project_id INTO v_project FROM public.project_locations WHERE id = t.location_id;
  SELECT name INTO vname FROM public.vendors WHERE id = i.vendor_id;
  INSERT INTO public.vendor_bills (vendor_id, vendor_name, bill_date, due_date, status, subtotal, total, remaining_amount, submitted_by_vendor, submitted_at, memo, notes)
  VALUES (i.vendor_id, vname, current_date, current_date + 30, 'open', i.total, i.total, i.total, true, i.submitted_at,
          left(t.number || ' week of ' || i.week_start || COALESCE(' · agency invoice ' || i.agency_number, ''), 200),
          'Created from an approved agency invoice. ' || t.number || ', week of ' || i.week_start || ' to ' || (i.week_start + 6) || '.' || COALESCE(' Payment terms: ' || t.payment_terms || '.', ''))
  RETURNING id, number INTO v_bill, v_num;
  FOR pos IN
    SELECT l.value->>'position' AS label, max((l.value->>'rate')::numeric) AS rate, max((l.value->>'ot_multiplier')::numeric) AS mult,
           sum((l.value->>'regular_hours')::numeric) AS reg, sum((l.value->>'ot_hours')::numeric) AS ot,
           sum((l.value->>'per_diem')::numeric) AS pd, sum((l.value->>'lodging')::numeric) AS lodg, sum((l.value->>'days_worked')::int) AS days,
           sum((l.value->>'labor')::numeric) AS labor
      FROM jsonb_array_elements(w->'lines') l WHERE (l.value->>'total')::numeric > 0 GROUP BY 1 ORDER BY 1
  LOOP
    -- Labor is one line per position priced so that it adds up to the statement to the cent.
    IF pos.reg > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · regular hours', pos.reg, pos.rate, pos.labor - round(pos.ot * pos.rate * pos.mult, 2)); END IF;
    IF pos.ot > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · overtime hours', pos.ot, round(pos.rate * pos.mult, 4), round(pos.ot * pos.rate * pos.mult, 2)); END IF;
    IF pos.pd > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · per diem (days worked)', pos.days, round(pos.pd / pos.days, 4), pos.pd); END IF;
    IF pos.lodg > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · lodging allowance', pos.days, round(pos.lodg / pos.days, 4), pos.lodg); END IF;
  END LOOP;
  UPDATE public.agency_invoices SET status = 'approved', decided_by = auth.uid(), decided_at = now(), shared_note = NULLIF(left(btrim(COALESCE(p_note, '')), 500), ''), vendor_bill_id = v_bill WHERE id = p_id;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_approved', 'agency_invoice', p_id, t.number, true,
          jsonb_build_object('vendor_id', i.vendor_id, 'week_start', i.week_start, 'total', i.total, 'vendor_bill_id', v_bill, 'vendor_bill_number', v_num));
  RETURN jsonb_build_object('status', 'approved', 'vendor_bill_id', v_bill, 'vendor_bill_number', v_num);
END $fn$;

CREATE FUNCTION public.agency_invoices_portal(p_task_order uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'week_start', i.week_start, 'agency_number', i.agency_number, 'status', i.status, 'total', i.total,
      'submitted_at', i.submitted_at, 'decided_at', i.decided_at, 'shared_note', i.shared_note, 'paid', (SELECT b.status = 'paid' FROM public.vendor_bills b WHERE b.id = i.vendor_bill_id))
      ORDER BY i.week_start DESC, i.submitted_at DESC)
    FROM public.agency_invoices i WHERE i.task_order_id = p_task_order AND i.vendor_id = vid), '[]'::jsonb);
END $fn$;

REVOKE ALL ON FUNCTION public._agency_week(uuid, date), public.agency_hours_portal(uuid, date), public.agency_invoice_submit(uuid, date, text, numeric), public.agency_week_staff(uuid, date),
  public.agency_invoices_staff(uuid), public.agency_invoice_decide(uuid, boolean, text), public.agency_invoices_portal(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._agency_week(uuid, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_hours_portal(uuid, date), public.agency_invoice_submit(uuid, date, text, numeric), public.agency_week_staff(uuid, date),
  public.agency_invoices_staff(uuid), public.agency_invoice_decide(uuid, boolean, text), public.agency_invoices_portal(uuid) TO authenticated, service_role;