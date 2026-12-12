-- 1) Consent versions: the agency project-text wording is its own version, accepted as current.
CREATE OR REPLACE FUNCTION public.current_consent_versions()
 RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'biometric', jsonb_build_array('bio-v1-2026-12'),
    'sms',       jsonb_build_array('sms-v5-2026-12-profile', 'sms-v4-2026-12-terms-sms', 'agency-project-text-v1-2026-12'),
    'terms',     jsonb_build_array('terms-v1-2026-12'))
$function$;

ALTER TABLE public.agency_worker_onboarding
  ADD COLUMN IF NOT EXISTS text_consent_version text,
  ADD COLUMN IF NOT EXISTS email_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_consent_version text;

CREATE OR REPLACE FUNCTION public.agency_worker_form(p_personnel uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'first_name', p.first_name, 'last_name', p.last_name,
    'email', CASE WHEN NULLIF(btrim(p.email), '') IS NULL OR p.email LIKE '%@no-email.%' THEN NULL ELSE p.email END,
    'zip', NULLIF(btrim(p.zip), ''),
    'shirt_size', NULLIF(btrim(p.shirt_size), ''), 'boot_size', NULLIF(btrim(p.boot_size), ''),
    'phone_last4', right(public.normalize_phone(p.phone), 4),
    'has_photo', (NULLIF(CASE WHEN p.photo_url LIKE 'https://ui-avatars.com/%' THEN '' ELSE p.photo_url END, '') IS NOT NULL AND p.biometric_consent_at IS NOT NULL),
    'employer_ack', o.employer_ack_at IS NOT NULL, 'location', o.location_consent,
    'text_consent', o.text_consent_at IS NOT NULL,
    'email_consent', o.email_consent_at IS NOT NULL,
    'asks', public.agency_worker_form_asks(p.id),
    'completed_at', o.completed_at)
  FROM public.personnel p JOIN public.vendors v ON v.id = p.vendor_id AND v.is_staffing_agency AND v.deleted_at IS NULL
  LEFT JOIN public.agency_worker_onboarding o ON o.personnel_id = p.id
  WHERE p.id = p_personnel AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND public.personnel_kind(p.id) = 'agency';
$function$;

-- Submit. Required: the short list, an answer to the location question, the text consent, the email consent when an
-- email is on file, and the employer acceptance. Consents are for project messages only and keep time and version.
CREATE OR REPLACE FUNCTION public.agency_worker_form_submit(p_personnel uuid, p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f jsonb := public.agency_worker_form(p_personnel); vid uuid; v_missing text[];
  v_text boolean := COALESCE((p->>'text_consent')::boolean, false); v_email boolean := COALESCE((p->>'email_consent')::boolean, false);
  v_has_email boolean; v_lang text := CASE WHEN p->>'language' = 'es' THEN 'es' ELSE 'en' END; v_now timestamptz := now();
  v_loc boolean := CASE WHEN jsonb_typeof(p->'location') = 'boolean' THEN (p->>'location')::boolean END; v_was boolean; v_name text;
  v_ack_version constant text := 'agency-employer-v1-2026-12'; v_loc_version constant text := 'agency-mobe-v1-2026-12';
  v_text_version constant text := 'agency-project-text-v1-2026-12'; v_email_version constant text := 'agency-project-email-v1-2026-12';
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  IF f IS NULL THEN RAISE EXCEPTION 'Not available for this profile'; END IF;
  v_has_email := NULLIF(f->>'email', '') IS NOT NULL;
  v_missing := COALESCE(public.agency_worker_form_missing(p_personnel), '{}');
  IF v_loc IS NULL THEN v_missing := array_append(v_missing, 'location'); END IF;
  IF NOT v_text THEN v_missing := array_append(v_missing, 'text_consent'); END IF;
  IF v_has_email AND NOT v_email THEN v_missing := array_append(v_missing, 'email_consent'); END IF;
  IF NOT COALESCE((p->>'employer_ack')::boolean, false) THEN v_missing := array_append(v_missing, 'employer_ack'); END IF;
  IF array_length(v_missing, 1) > 0 THEN RETURN jsonb_build_object('ok', false, 'missing', to_jsonb(v_missing), 'form', f); END IF;
  SELECT vendor_id, COALESCE(travel_tracking, false), concat_ws(' ', first_name, last_name) INTO vid, v_was, v_name FROM public.personnel WHERE id = p_personnel;
  INSERT INTO public.agency_worker_onboarding (personnel_id, vendor_id, employer_ack_at, employer_ack_version, location_consent, location_consent_at, location_consent_version,
    text_scope, text_consent_at, text_consent_version, email_consent_at, email_consent_version, language, completed_at)
  VALUES (p_personnel, vid, v_now, v_ack_version, v_loc, v_now, v_loc_version, 'project', v_now, v_text_version,
    CASE WHEN v_has_email THEN v_now END, CASE WHEN v_has_email THEN v_email_version END, v_lang, v_now)
  ON CONFLICT (personnel_id) DO UPDATE SET vendor_id = EXCLUDED.vendor_id, employer_ack_at = v_now, employer_ack_version = v_ack_version,
    location_consent = v_loc, location_consent_at = v_now, location_consent_version = v_loc_version,
    text_scope = 'project', text_consent_at = v_now, text_consent_version = v_text_version,
    email_consent_at = EXCLUDED.email_consent_at, email_consent_version = EXCLUDED.email_consent_version,
    language = v_lang, completed_at = COALESCE(public.agency_worker_onboarding.completed_at, v_now), updated_at = v_now;
  IF v_was IS DISTINCT FROM v_loc THEN
    UPDATE public.personnel SET travel_tracking = v_loc, travel_tracking_at = v_now, travel_consent_version = CASE WHEN v_loc THEN v_loc_version ELSE travel_consent_version END WHERE id = p_personnel;
    INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, changes_before, changes_after, metadata)
    VALUES (NULL, 'agency worker form', CASE WHEN v_loc THEN 'location_checkin_on' ELSE 'location_checkin_off' END, 'personnel', p_personnel, true,
            jsonb_build_object('location_checkin', v_was), jsonb_build_object('location_checkin', v_loc), jsonb_build_object('personnel_name', v_name, 'version', v_loc_version));
  END IF;
  -- Project-notification consent only. Recruiting senders skip agency workers whatever this says. A STOP reply is never undone here.
  UPDATE public.personnel SET sms_consent_at = v_now, sms_consent_version = v_text_version WHERE id = p_personnel;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (NULL, '', 'agency_worker_onboarding_submitted', 'personnel', p_personnel, true,
          jsonb_build_object('vendor_id', vid, 'text_consent', true, 'text_version', v_text_version, 'email_consent', v_has_email, 'email_version', CASE WHEN v_has_email THEN v_email_version END,
                             'language', v_lang, 'employer_ack_version', v_ack_version, 'location_checkin', v_loc, 'location_version', v_loc_version));
  RETURN jsonb_build_object('ok', true, 'form', public.agency_worker_form(p_personnel));
END $function$;
REVOKE ALL ON FUNCTION public.agency_worker_form(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_worker_form(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) TO service_role;

-- 2) Pay separation. An agency worker (same derived rule as the badge) is paid only through the agency's weekly invoice.
CREATE OR REPLACE FUNCTION public.personnel_agency_name(p_id uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT v.name FROM public.personnel p JOIN public.vendors v ON v.id = p.vendor_id
   WHERE p.id = p_id AND public.personnel_kind(p.id) = 'agency';
$function$;
REVOKE ALL ON FUNCTION public.personnel_agency_name(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_agency_name(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.agency_personnel_among(p_ids uuid[])
 RETURNS TABLE(personnel_id uuid, agency text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p.id, v.name FROM public.personnel p JOIN public.vendors v ON v.id = p.vendor_id
   WHERE p.id = ANY (COALESCE(p_ids, '{}'::uuid[])) AND public.personnel_kind(p.id) = 'agency'
     AND (COALESCE(auth.role(), '') = 'service_role' OR COALESCE((SELECT public.is_office_staff((SELECT auth.uid()))), false));
$function$;
REVOKE ALL ON FUNCTION public.agency_personnel_among(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_personnel_among(uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._agency_pay_refuse(p_personnel uuid, p_what text)
 RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a text; n text;
BEGIN
  IF p_personnel IS NULL THEN RETURN; END IF;
  a := public.personnel_agency_name(p_personnel);
  IF a IS NULL THEN RETURN; END IF;
  SELECT NULLIF(btrim(concat_ws(' ', first_name, last_name)), '') INTO n FROM public.personnel WHERE id = p_personnel;
  RAISE EXCEPTION '% works for the agency % and is paid only through that agency''s weekly invoice. % is not allowed.', COALESCE(n, 'This person'), a, p_what USING ERRCODE = 'AG001';
END $function$;
REVOKE ALL ON FUNCTION public._agency_pay_refuse(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_agency_pay()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record;
BEGIN
  IF TG_TABLE_NAME = 'personnel_payments' THEN
    PERFORM public._agency_pay_refuse(NEW.personnel_id, 'Adding them to a Fairfield pay run');
  ELSIF TG_TABLE_NAME = 'personnel_expenses' THEN
    IF NEW.category ILIKE 'per%diem%' THEN PERFORM public._agency_pay_refuse(NEW.personnel_id, 'A Fairfield per diem for them'); END IF;
  ELSIF TG_TABLE_NAME = 'travel_trip_pay' THEN
    PERFORM public._agency_pay_refuse((SELECT t.personnel_id FROM public.travel_trips t WHERE t.id = NEW.trip_id), 'Travel pay for them');
  ELSIF TG_TABLE_NAME = 'vendor_bills' THEN
    FOR r IN SELECT p.id FROM public.personnel p WHERE p.linked_vendor_id = NEW.vendor_id LOOP
      PERFORM public._agency_pay_refuse(r.id, 'A bill to them as an individual');
    END LOOP;
  ELSIF TG_TABLE_NAME = 'time_entries' THEN
    IF NEW.vendor_bill_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.vendor_bill_id IS DISTINCT FROM NEW.vendor_bill_id) THEN
      PERFORM public._agency_pay_refuse(NEW.personnel_id, 'A bill made from their time entries');
    END IF;
  ELSIF TG_TABLE_NAME = 'personnel' THEN
    IF NEW.linked_vendor_id IS NOT NULL AND OLD.linked_vendor_id IS DISTINCT FROM NEW.linked_vendor_id THEN
      PERFORM public._agency_pay_refuse(NEW.id, 'An individual vendor record for bills to them');
    END IF;
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.guard_agency_pay() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_agency_pay_guard ON public.personnel_payments;
CREATE TRIGGER zz_agency_pay_guard BEFORE INSERT ON public.personnel_payments FOR EACH ROW EXECUTE FUNCTION public.guard_agency_pay();
DROP TRIGGER IF EXISTS zz_agency_pay_guard ON public.personnel_expenses;
CREATE TRIGGER zz_agency_pay_guard BEFORE INSERT ON public.personnel_expenses FOR EACH ROW EXECUTE FUNCTION public.guard_agency_pay();
DROP TRIGGER IF EXISTS zz_agency_pay_guard ON public.travel_trip_pay;
CREATE TRIGGER zz_agency_pay_guard BEFORE INSERT ON public.travel_trip_pay FOR EACH ROW EXECUTE FUNCTION public.guard_agency_pay();
DROP TRIGGER IF EXISTS zz_agency_pay_guard ON public.vendor_bills;
CREATE TRIGGER zz_agency_pay_guard BEFORE INSERT ON public.vendor_bills FOR EACH ROW EXECUTE FUNCTION public.guard_agency_pay();
DROP TRIGGER IF EXISTS zz_agency_pay_guard_ins ON public.time_entries;
CREATE TRIGGER zz_agency_pay_guard_ins BEFORE INSERT ON public.time_entries FOR EACH ROW WHEN (NEW.vendor_bill_id IS NOT NULL) EXECUTE FUNCTION public.guard_agency_pay();
DROP TRIGGER IF EXISTS zz_agency_pay_guard_upd ON public.time_entries;
CREATE TRIGGER zz_agency_pay_guard_upd BEFORE UPDATE OF vendor_bill_id ON public.time_entries FOR EACH ROW WHEN (NEW.vendor_bill_id IS NOT NULL) EXECUTE FUNCTION public.guard_agency_pay();
DROP TRIGGER IF EXISTS zz_agency_pay_guard ON public.personnel;
CREATE TRIGGER zz_agency_pay_guard BEFORE UPDATE OF linked_vendor_id ON public.personnel FOR EACH ROW EXECUTE FUNCTION public.guard_agency_pay();