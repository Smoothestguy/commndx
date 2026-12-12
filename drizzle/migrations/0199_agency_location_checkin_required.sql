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
    'employer_ack', o.employer_ack_at IS NOT NULL,
    -- Owner rule (Dec 12 2026): location check-in is required for agency workers. Only "Allow" counts as an answer;
    -- an earlier "Don't allow" reads as unanswered so the person is asked again.
    'location', CASE WHEN o.location_consent THEN true END,
    'text_consent', o.text_consent_at IS NOT NULL,
    'email_consent', o.email_consent_at IS NOT NULL,
    'asks', public.agency_worker_form_asks(p.id),
    'completed_at', o.completed_at)
  FROM public.personnel p JOIN public.vendors v ON v.id = p.vendor_id AND v.is_staffing_agency AND v.deleted_at IS NULL
  LEFT JOIN public.agency_worker_onboarding o ON o.personnel_id = p.id
  WHERE p.id = p_personnel AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND public.personnel_kind(p.id) = 'agency';
$function$;

CREATE OR REPLACE FUNCTION public.agency_worker_form_complete(p_personnel uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.agency_worker_onboarding o WHERE o.personnel_id = p_personnel AND o.completed_at IS NOT NULL AND COALESCE(o.location_consent, false))
     AND COALESCE(array_remove(public.agency_worker_form_missing(p_personnel), 'photo'), '{}') = '{}'::text[];
$function$;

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
  -- Required: only "Allow" finishes the form.
  IF v_loc IS NOT TRUE THEN v_missing := array_append(v_missing, 'location'); END IF;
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
    UPDATE public.personnel SET travel_tracking = v_loc, travel_tracking_at = v_now, travel_consent_version = v_loc_version WHERE id = p_personnel;
    INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, changes_before, changes_after, metadata)
    VALUES (NULL, 'agency worker form', 'location_checkin_on', 'personnel', p_personnel, true,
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