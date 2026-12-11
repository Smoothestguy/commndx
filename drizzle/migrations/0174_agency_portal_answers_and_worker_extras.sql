-- 1. Contact details the agency itself entered (owner: FF-held phone and email stay hidden from the agency).
CREATE TABLE public.agency_worker_contacts (
  personnel_id uuid PRIMARY KEY REFERENCES public.personnel(id) ON DELETE CASCADE,
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  phone text, email text,
  entered_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_worker_contacts_vendor ON public.agency_worker_contacts (vendor_id);
GRANT SELECT ON public.agency_worker_contacts TO authenticated;
GRANT ALL ON public.agency_worker_contacts TO service_role;
ALTER TABLE public.agency_worker_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read agency worker contacts" ON public.agency_worker_contacts FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY agency_portal_no_direct_access ON public.agency_worker_contacts AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

-- 2. Overtime rule per task order (owner: weekly over 40 by default, overridable).
ALTER TABLE public.agency_task_orders
  ADD COLUMN ot_basis text NOT NULL DEFAULT 'weekly' CHECK (ot_basis IN ('weekly', 'daily', 'none')),
  ADD COLUMN ot_after_hours numeric NOT NULL DEFAULT 40 CHECK (ot_after_hours > 0 AND ot_after_hours <= 168);

CREATE OR REPLACE FUNCTION public._agency_to_snapshot(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object(
    'number', t.number, 'title', t.title, 'agency', v.name,
    'site', jsonb_build_object('name', l.name, 'address', l.address, 'city', l.city, 'state', l.state),
    'start_date', t.start_date, 'end_date', t.end_date, 'shifts', t.shifts,
    'positions', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', p.label, 'headcount', p.headcount, 'agency_rate', p.agency_rate, 'ot_multiplier', p.ot_multiplier) ORDER BY p.sort, p.label)
                             FROM public.agency_task_order_positions p WHERE p.task_order_id = t.id), '[]'::jsonb),
    'ot_basis', t.ot_basis, 'ot_after_hours', t.ot_after_hours,
    'per_diem_rate', t.per_diem_rate,
    'lodging', t.lodging, 'lodging_rate', t.lodging_rate, 'lodging_note', t.lodging_note,
    'mob_demob', t.mob_demob, 'mob_demob_amount', t.mob_demob_amount, 'mob_demob_note', t.mob_demob_note,
    'payment_terms', t.payment_terms, 'timesheet_cadence', t.timesheet_cadence, 'terms_text', t.terms_text,
    'company_requirements', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label) ORDER BY r.sort, r.key) FROM public.agency_requirements r WHERE r.task_order_id = t.id AND r.scope = 'company'), '[]'::jsonb),
    'worker_requirements', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label) ORDER BY r.sort, r.key) FROM public.agency_requirements r WHERE r.task_order_id = t.id AND r.scope = 'worker'), '[]'::jsonb))
  FROM public.agency_task_orders t JOIN public.vendors v ON v.id = t.vendor_id JOIN public.project_locations l ON l.id = t.location_id
  WHERE t.id = p_id;
$fn$;

CREATE OR REPLACE FUNCTION public.agency_task_order_save(p_id uuid, p_order jsonb, p_positions jsonb, p_requirements jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_id uuid := p_id; v_loc uuid; v_project uuid;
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
    ot_basis = COALESCE(NULLIF(p_order->>'ot_basis', ''), 'weekly'),
    ot_after_hours = COALESCE(NULLIF(p_order->>'ot_after_hours', '')::numeric, CASE WHEN p_order->>'ot_basis' = 'daily' THEN 8 ELSE 40 END),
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

-- 3. Agency worker profile extras (emergency contact, languages, certifications, government ID). Service-only: the
--    profile link function calls these after the phone code.
CREATE FUNCTION public.agency_worker_extras(p_personnel uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE WHEN public.personnel_kind(p.id) <> 'agency' THEN NULL ELSE jsonb_build_object(
    'emergency', (SELECT jsonb_build_object('name', e.contact_name, 'relationship', e.relationship, 'phone', e.phone)
                    FROM public.emergency_contacts e WHERE e.personnel_id = p.id ORDER BY e.is_primary DESC NULLS LAST, e.created_at LIMIT 1),
    'languages', COALESCE((SELECT jsonb_agg(l.language ORDER BY l.language) FROM public.personnel_languages l WHERE l.personnel_id = p.id), '[]'::jsonb),
    'certifications', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.certification_name, 'organization', c.issuing_organization, 'expiry_date', c.expiry_date) ORDER BY c.created_at)
                                  FROM public.personnel_certifications c WHERE c.personnel_id = p.id), '[]'::jsonb),
    'id_on_file', EXISTS (SELECT 1 FROM public.personnel_documents d WHERE d.personnel_id = p.id AND d.document_type = 'government_id')) END
  FROM public.personnel p WHERE p.id = p_personnel AND p.deleted_at IS NULL;
$fn$;

CREATE FUNCTION public.agency_worker_extras_save(p_personnel uuid, p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE e jsonb := p->'emergency'; ph text; c jsonb; langs CONSTANT text[] := ARRAY['English', 'Spanish', 'Portuguese', 'Haitian Creole', 'Other'];
BEGIN
  IF public.personnel_kind(p_personnel) IS DISTINCT FROM 'agency' THEN RAISE EXCEPTION 'Not available for this profile'; END IF;
  IF e IS NOT NULL AND jsonb_typeof(e) = 'object' THEN
    ph := public.normalize_phone(e->>'phone');
    IF length(btrim(COALESCE(e->>'name', ''))) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Enter the emergency contact name'; END IF;
    IF ph IS NULL OR length(ph) <> 10 THEN RAISE EXCEPTION 'Enter a 10-digit emergency contact phone'; END IF;
    DELETE FROM public.emergency_contacts WHERE personnel_id = p_personnel;
    INSERT INTO public.emergency_contacts (personnel_id, contact_name, relationship, phone, is_primary)
    VALUES (p_personnel, btrim(e->>'name'), NULLIF(left(btrim(COALESCE(e->>'relationship', '')), 60), ''), ph, true);
  END IF;
  IF jsonb_typeof(p->'languages') = 'array' THEN
    DELETE FROM public.personnel_languages WHERE personnel_id = p_personnel;
    INSERT INTO public.personnel_languages (personnel_id, language)
    SELECT DISTINCT p_personnel, x.value FROM jsonb_array_elements_text(p->'languages') x(value) WHERE x.value = ANY (langs);
  END IF;
  IF jsonb_typeof(p->'add_certifications') = 'array' THEN
    IF (SELECT count(*) FROM public.personnel_certifications WHERE personnel_id = p_personnel) + jsonb_array_length(p->'add_certifications') > 30 THEN RAISE EXCEPTION 'Too many certifications'; END IF;
    FOR c IN SELECT value FROM jsonb_array_elements(p->'add_certifications') LOOP
      IF length(btrim(COALESCE(c->>'name', ''))) BETWEEN 2 AND 160 THEN
        INSERT INTO public.personnel_certifications (personnel_id, certification_name, issuing_organization, expiry_date)
        VALUES (p_personnel, btrim(c->>'name'), NULLIF(left(btrim(COALESCE(c->>'organization', '')), 160), ''), NULLIF(c->>'expiry_date', '')::date);
      END IF;
    END LOOP;
  END IF;
  IF jsonb_typeof(p->'remove_certifications') = 'array' THEN
    DELETE FROM public.personnel_certifications WHERE personnel_id = p_personnel AND id::text IN (SELECT jsonb_array_elements_text(p->'remove_certifications'));
  END IF;
  RETURN public.agency_worker_extras(p_personnel);
END $fn$;
REVOKE ALL ON FUNCTION public.agency_worker_extras(uuid), public.agency_worker_extras_save(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_worker_extras(uuid), public.agency_worker_extras_save(uuid, jsonb) TO service_role;

-- 4. Team list: only contact details the agency typed, plus what the worker put on file.
CREATE OR REPLACE FUNCTION public.agency_team_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'people', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
        'can_link', public.normalize_phone(p.phone) IS NOT NULL,
        'phone', (SELECT c.phone FROM public.agency_worker_contacts c WHERE c.personnel_id = p.id AND c.vendor_id = vid),
        'email', (SELECT c.email FROM public.agency_worker_contacts c WHERE c.personnel_id = p.id AND c.vendor_id = vid),
        'added_at', p.created_at,
        'missing', COALESCE((SELECT jsonb_agg(jsonb_build_object('gap', g.gap, 'level', g.level) ORDER BY g.ord)
                               FROM public._profile_gaps_core('personnel', p.id, NULL) g WHERE g.gap NOT IN ('availability', 'work_auth', 'email')), '[]'::jsonb),
        'extras', public.agency_worker_extras(p.id),
        'link', (SELECT jsonb_build_object('created_at', r.created_at, 'opened_at', r.opened_at, 'completed_at', r.completed_at, 'expires_at', r.expires_at)
                   FROM public.profile_update_requests r WHERE r.entity_type = 'personnel' AND r.entity_id = p.id ORDER BY r.created_at DESC LIMIT 1)
      ) ORDER BY p.last_name, p.first_name)
      FROM public.personnel p WHERE p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND p.status <> 'do_not_hire'), '[]'::jsonb),
    'in_review', (SELECT count(*) FROM public.agency_team_requests r WHERE r.vendor_id = vid AND r.status = 'review'));
END $fn$;

-- The agency's own contact details for one of its people. Never changes what FF holds.
CREATE FUNCTION public.agency_team_contact(p_personnel uuid, p_phone text, p_email text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); ph text := public.normalize_phone(p_phone); em text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.personnel p WHERE p.id = p_personnel AND p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL) THEN RAISE EXCEPTION 'Person not found'; END IF;
  IF NULLIF(btrim(COALESCE(p_phone, '')), '') IS NOT NULL AND (ph IS NULL OR length(ph) <> 10) THEN RAISE EXCEPTION 'Enter a 10-digit mobile number'; END IF;
  IF em IS NOT NULL AND (em NOT LIKE '%_@_%._%' OR length(em) > 255) THEN RAISE EXCEPTION 'Enter a valid email'; END IF;
  INSERT INTO public.agency_worker_contacts (personnel_id, vendor_id, phone, email, entered_by) VALUES (p_personnel, vid, ph, em, auth.uid())
  ON CONFLICT (personnel_id) DO UPDATE SET vendor_id = vid, phone = EXCLUDED.phone, email = EXCLUDED.email, entered_by = auth.uid(), updated_at = now();
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_worker_contact_saved', 'personnel', p_personnel, true, jsonb_build_object('vendor_id', vid));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.agency_team_contact(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_team_contact(uuid, text, text) TO authenticated, service_role;

-- A worker the agency adds: remember the number the agency typed as the agency's own contact detail.
CREATE FUNCTION public.agency_worker_contact_on_add() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := (NEW.metadata->>'vendor_id')::uuid;
BEGIN
  IF NEW.action_type = 'agency_worker_added' AND vid IS NOT NULL THEN
    INSERT INTO public.agency_worker_contacts (personnel_id, vendor_id, phone, entered_by)
    SELECT p.id, vid, public.normalize_phone(p.phone), NEW.user_id FROM public.personnel p WHERE p.id = NEW.resource_id AND p.vendor_id = vid
    ON CONFLICT (personnel_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.agency_worker_contact_on_add() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER agency_worker_contact_on_add AFTER INSERT ON public.audit_logs FOR EACH ROW WHEN (NEW.action_type = 'agency_worker_added') EXECUTE FUNCTION public.agency_worker_contact_on_add();