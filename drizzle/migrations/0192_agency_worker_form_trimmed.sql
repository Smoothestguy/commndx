
-- Agency worker form, trimmed by the owner: profile, hour tracking and mobilization tracking only.
ALTER TABLE public.agency_task_orders ADD COLUMN IF NOT EXISTS frg_issues_gear boolean NOT NULL DEFAULT false;
ALTER TABLE public.project_locations ADD COLUMN IF NOT EXISTS frg_issues_gear boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.agency_task_orders.frg_issues_gear IS 'Fairfield issues gear on this task order: the agency worker form then asks for shirt and boot size.';
COMMENT ON COLUMN public.project_locations.frg_issues_gear IS 'Fairfield issues gear at this site: the agency worker form then asks for shirt and boot size.';
ALTER TABLE public.agency_worker_onboarding
  ADD COLUMN IF NOT EXISTS location_consent boolean,
  ADD COLUMN IF NOT EXISTS location_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS location_consent_version text;
COMMENT ON COLUMN public.agency_worker_onboarding.location_consent IS 'Answer to "Allow location check-in for mobilization and arrival?"; with its time and wording version.';
COMMENT ON COLUMN public.agency_worker_onboarding.site_terms_version IS 'DEPRECATED: the separate site-terms agreement was removed; the employer acceptance covers it.';
COMMENT ON COLUMN public.agency_worker_onboarding.site_terms_accepted_at IS 'DEPRECATED: the separate site-terms agreement was removed; the employer acceptance covers it.';

CREATE OR REPLACE FUNCTION public.agency_task_order_save(p_id uuid, p_order jsonb, p_positions jsonb, p_requirements jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    net_days = COALESCE(NULLIF(p_order->>'net_days', '')::integer, 30),
    payment_terms = 'Net ' || COALESCE(NULLIF(p_order->>'net_days', '')::integer, 30) || ' days from the invoice date',
    timesheet_cadence = COALESCE(NULLIF(p_order->>'timesheet_cadence', ''), 'weekly'),
    terms_text = NULLIF(btrim(COALESCE(p_order->>'terms_text', '')), ''),
    frg_issues_gear = COALESCE((p_order->>'frg_issues_gear')::boolean, false)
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
END $function$;

-- What the form asks beyond the fixed list: sizes only when Fairfield issues gear, certifications only when a task order requires one.
CREATE OR REPLACE FUNCTION public.agency_worker_form_asks(p_personnel uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object(
    'gear', EXISTS (SELECT 1 FROM public.agency_task_orders t JOIN public.project_locations l ON l.id = t.location_id
                     WHERE t.vendor_id = p.vendor_id AND t.status NOT IN ('closed', 'cancelled') AND (t.frg_issues_gear OR l.frg_issues_gear))
         OR EXISTS (SELECT 1 FROM public.location_assignments a JOIN public.project_locations l ON l.id = a.location_id
                     WHERE a.personnel_id = p.id AND l.frg_issues_gear AND (a.status = 'pending' OR (a.status = 'active' AND (a.unassigned_at IS NULL OR a.unassigned_at > now())))),
    'certs', EXISTS (SELECT 1 FROM public.agency_requirements r JOIN public.agency_task_orders t ON t.id = r.task_order_id
                      WHERE t.vendor_id = p.vendor_id AND t.status NOT IN ('closed', 'cancelled') AND r.scope = 'worker' AND r.key = 'certifications'))
  FROM public.personnel p WHERE p.id = p_personnel;
$fn$;

CREATE OR REPLACE FUNCTION public.agency_worker_form(p_personnel uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object(
    'first_name', p.first_name, 'last_name', p.last_name,
    'email', CASE WHEN NULLIF(btrim(p.email), '') IS NULL OR p.email LIKE '%@no-email.%' THEN NULL ELSE p.email END,
    'zip', NULLIF(btrim(p.zip), ''),
    'shirt_size', NULLIF(btrim(p.shirt_size), ''), 'boot_size', NULLIF(btrim(p.boot_size), ''),
    'phone_last4', right(public.normalize_phone(p.phone), 4),
    'has_photo', (NULLIF(CASE WHEN p.photo_url LIKE 'https://ui-avatars.com/%' THEN '' ELSE p.photo_url END, '') IS NOT NULL AND p.biometric_consent_at IS NOT NULL),
    'employer_ack', o.employer_ack_at IS NOT NULL, 'location', o.location_consent,
    'text_consent', o.text_consent_at IS NOT NULL AND NOT COALESCE(p.sms_opted_out, false),
    'asks', public.agency_worker_form_asks(p.id),
    'completed_at', o.completed_at)
  FROM public.personnel p JOIN public.vendors v ON v.id = p.vendor_id AND v.is_staffing_agency AND v.deleted_at IS NULL
  LEFT JOIN public.agency_worker_onboarding o ON o.personnel_id = p.id
  WHERE p.id = p_personnel AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND public.personnel_kind(p.id) = 'agency';
$fn$;

-- What is still missing from the worker's side of the trimmed form (the two answers given at Submit are checked there).
CREATE OR REPLACE FUNCTION public.agency_worker_form_missing(p_personnel uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT array_remove(ARRAY[
    CASE WHEN NULLIF(f->>'first_name', '') IS NULL OR NULLIF(f->>'last_name', '') IS NULL THEN 'name' END,
    CASE WHEN NOT (f->>'has_photo')::boolean THEN 'photo' END,
    CASE WHEN x IS NULL OR jsonb_typeof(x->'emergency') <> 'object' THEN 'emergency' END,
    CASE WHEN (f->'asks'->>'gear')::boolean AND f->>'shirt_size' IS NULL THEN 'shirt_size' END,
    CASE WHEN (f->'asks'->>'gear')::boolean AND f->>'boot_size' IS NULL THEN 'boot_size' END], NULL)
  FROM (SELECT public.agency_worker_form(p_personnel) AS f, public.agency_worker_extras(p_personnel) AS x) s WHERE f IS NOT NULL;
$fn$;

-- Submit. Required: legal name, photo with consent, emergency contact, an answer to the location question and the employer
-- acceptance; sizes only when Fairfield issues gear. Nothing here touches tax, bank or pay data.
CREATE OR REPLACE FUNCTION public.agency_worker_form_submit(p_personnel uuid, p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE f jsonb := public.agency_worker_form(p_personnel); vid uuid; v_missing text[];
  v_text boolean := COALESCE((p->>'text_consent')::boolean, false); v_lang text := CASE WHEN p->>'language' = 'es' THEN 'es' ELSE 'en' END; v_now timestamptz := now();
  v_loc boolean := CASE WHEN jsonb_typeof(p->'location') = 'boolean' THEN (p->>'location')::boolean END; v_was boolean; v_name text;
  v_ack_version constant text := 'agency-employer-v1-2026-12'; v_loc_version constant text := 'agency-mobe-v1-2026-12';
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  IF f IS NULL THEN RAISE EXCEPTION 'Not available for this profile'; END IF;
  v_missing := COALESCE(public.agency_worker_form_missing(p_personnel), '{}');
  IF v_loc IS NULL THEN v_missing := array_append(v_missing, 'location'); END IF;
  IF NOT COALESCE((p->>'employer_ack')::boolean, false) THEN v_missing := array_append(v_missing, 'employer_ack'); END IF;
  IF array_length(v_missing, 1) > 0 THEN RETURN jsonb_build_object('ok', false, 'missing', to_jsonb(v_missing), 'form', f); END IF;
  SELECT vendor_id, COALESCE(travel_tracking, false), concat_ws(' ', first_name, last_name) INTO vid, v_was, v_name FROM public.personnel WHERE id = p_personnel;
  INSERT INTO public.agency_worker_onboarding (personnel_id, vendor_id, employer_ack_at, employer_ack_version, location_consent, location_consent_at, location_consent_version, text_scope, text_consent_at, language, completed_at)
  VALUES (p_personnel, vid, v_now, v_ack_version, v_loc, v_now, v_loc_version, CASE WHEN v_text THEN 'project' END, CASE WHEN v_text THEN v_now END, v_lang, v_now)
  ON CONFLICT (personnel_id) DO UPDATE SET vendor_id = EXCLUDED.vendor_id, employer_ack_at = v_now, employer_ack_version = v_ack_version,
    location_consent = v_loc, location_consent_at = v_now, location_consent_version = v_loc_version,
    text_scope = COALESCE(EXCLUDED.text_scope, public.agency_worker_onboarding.text_scope), text_consent_at = COALESCE(EXCLUDED.text_consent_at, public.agency_worker_onboarding.text_consent_at),
    language = v_lang, completed_at = COALESCE(public.agency_worker_onboarding.completed_at, v_now), updated_at = v_now;
  -- The arrival link keeps a location point at "Start route" and "I've arrived" only for people who allowed it.
  IF v_was IS DISTINCT FROM v_loc THEN
    UPDATE public.personnel SET travel_tracking = v_loc, travel_tracking_at = v_now, travel_consent_version = CASE WHEN v_loc THEN v_loc_version ELSE travel_consent_version END WHERE id = p_personnel;
    INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, changes_before, changes_after, metadata)
    VALUES (NULL, 'agency worker form', CASE WHEN v_loc THEN 'location_checkin_on' ELSE 'location_checkin_off' END, 'personnel', p_personnel, true,
            jsonb_build_object('location_checkin', v_was), jsonb_build_object('location_checkin', v_loc), jsonb_build_object('personnel_name', v_name, 'version', v_loc_version));
  END IF;
  -- Project-notification consent only. Recruiting senders skip agency workers whatever this says.
  IF v_text THEN
    UPDATE public.personnel SET sms_consent_at = v_now, sms_consent_version = public.current_consent_versions()->'sms'->>0 WHERE id = p_personnel;
  END IF;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (NULL, '', 'agency_worker_onboarding_submitted', 'personnel', p_personnel, true,
          jsonb_build_object('vendor_id', vid, 'text_consent', v_text, 'language', v_lang, 'employer_ack_version', v_ack_version, 'location_checkin', v_loc, 'location_version', v_loc_version));
  RETURN jsonb_build_object('ok', true, 'form', public.agency_worker_form(p_personnel));
END $fn$;

-- The agency's Team page: what each worker's form still needs, by the trimmed list.
CREATE OR REPLACE FUNCTION public.agency_team_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        'missing', COALESCE((SELECT jsonb_agg(jsonb_build_object('gap', g, 'level', 'required'))
                               FROM unnest(COALESCE(public.agency_worker_form_missing(p.id), '{}')
                                    || CASE WHEN EXISTS (SELECT 1 FROM public.agency_worker_onboarding o WHERE o.personnel_id = p.id AND o.completed_at IS NOT NULL) THEN '{}'::text[] ELSE ARRAY['confirm'] END) g), '[]'::jsonb),
        'extras', public.agency_worker_extras(p.id),
        'onboarding', (SELECT jsonb_build_object('completed_at', o.completed_at) FROM public.agency_worker_onboarding o WHERE o.personnel_id = p.id),
        'sites', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'state', CASE WHEN a.status = 'pending' THEN 'pending' ELSE 'active' END) ORDER BY l.name)
                             FROM public.location_assignments a JOIN public.project_locations l ON l.id = a.location_id
                            WHERE a.personnel_id = p.id AND (a.status = 'pending' OR (a.status = 'active' AND (a.unassigned_at IS NULL OR a.unassigned_at > now())))), '[]'::jsonb),
        'link', (SELECT jsonb_build_object('created_at', r.created_at, 'opened_at', r.opened_at, 'completed_at', r.completed_at, 'expires_at', r.expires_at)
                   FROM public.profile_update_requests r WHERE r.entity_type = 'personnel' AND r.entity_id = p.id ORDER BY r.created_at DESC LIMIT 1)
      ) ORDER BY p.last_name, p.first_name)
      FROM public.personnel p WHERE p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND p.status <> 'do_not_hire'), '[]'::jsonb),
    'in_review', (SELECT count(*) FROM public.agency_team_requests r WHERE r.vendor_id = vid AND r.status = 'review'));
END $function$;

REVOKE ALL ON FUNCTION public.agency_worker_form_asks(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agency_worker_form_missing(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agency_worker_form(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_asks(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_missing(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_worker_form(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) TO service_role;
