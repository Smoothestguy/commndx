ALTER TABLE public.agency_worker_onboarding ADD COLUMN IF NOT EXISTS employer_ack_version text;
COMMENT ON COLUMN public.agency_worker_onboarding.employer_ack_version IS 'Version of the employer acceptance wording ticked just above Submit; employer_ack_at is when.';

-- Final confirm step. Everything the form requires must be on file; nothing here touches tax, bank or pay data.
CREATE OR REPLACE FUNCTION public.agency_worker_form_submit(p_personnel uuid, p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE f jsonb := public.agency_worker_form(p_personnel); x jsonb; vid uuid; v_missing text[] := '{}';
  v_text boolean := COALESCE((p->>'text_consent')::boolean, false); v_lang text := CASE WHEN p->>'language' = 'es' THEN 'es' ELSE 'en' END; v_now timestamptz := now();
  v_ack_version constant text := 'agency-employer-v1-2026-12';
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  IF f IS NULL THEN RAISE EXCEPTION 'Not available for this profile'; END IF;
  x := public.agency_worker_extras(p_personnel);
  IF NULLIF(f->>'first_name', '') IS NULL OR NULLIF(f->>'last_name', '') IS NULL THEN v_missing := array_append(v_missing, 'name'); END IF;
  IF f->>'email' IS NULL THEN v_missing := array_append(v_missing, 'email'); END IF;
  IF f->>'zip' IS NULL THEN v_missing := array_append(v_missing, 'zip'); END IF;
  IF f->>'gender' IS NULL THEN v_missing := array_append(v_missing, 'sex'); END IF;
  IF f->>'shirt_size' IS NULL THEN v_missing := array_append(v_missing, 'shirt_size'); END IF;
  IF f->>'boot_size' IS NULL THEN v_missing := array_append(v_missing, 'boot_size'); END IF;
  IF NOT (f->>'has_photo')::boolean THEN v_missing := array_append(v_missing, 'photo'); END IF;
  IF x IS NULL OR jsonb_typeof(x->'emergency') <> 'object' THEN v_missing := array_append(v_missing, 'emergency'); END IF;
  IF x IS NULL OR jsonb_array_length(x->'languages') = 0 THEN v_missing := array_append(v_missing, 'languages'); END IF;
  IF NOT COALESCE((p->>'employer_ack')::boolean, false) THEN v_missing := array_append(v_missing, 'employer_ack'); END IF;
  IF NOT COALESCE((p->>'site_terms')::boolean, false) THEN v_missing := array_append(v_missing, 'site_terms'); END IF;
  IF array_length(v_missing, 1) > 0 THEN RETURN jsonb_build_object('ok', false, 'missing', to_jsonb(v_missing), 'form', f); END IF;
  SELECT vendor_id INTO vid FROM public.personnel WHERE id = p_personnel;
  INSERT INTO public.agency_worker_onboarding (personnel_id, vendor_id, employer_ack_at, employer_ack_version, site_terms_version, site_terms_accepted_at, text_scope, text_consent_at, language, completed_at)
  VALUES (p_personnel, vid, v_now, v_ack_version, 'agency-site-v1-2026-12', v_now, CASE WHEN v_text THEN 'project' END, CASE WHEN v_text THEN v_now END, v_lang, v_now)
  ON CONFLICT (personnel_id) DO UPDATE SET vendor_id = EXCLUDED.vendor_id, employer_ack_at = v_now, employer_ack_version = v_ack_version, site_terms_version = EXCLUDED.site_terms_version, site_terms_accepted_at = v_now,
    text_scope = COALESCE(EXCLUDED.text_scope, public.agency_worker_onboarding.text_scope), text_consent_at = COALESCE(EXCLUDED.text_consent_at, public.agency_worker_onboarding.text_consent_at),
    language = v_lang, completed_at = COALESCE(public.agency_worker_onboarding.completed_at, v_now), updated_at = v_now;
  -- Project-notification consent only. Recruiting senders skip agency workers whatever this says.
  IF v_text THEN
    UPDATE public.personnel SET sms_consent_at = v_now, sms_consent_version = public.current_consent_versions()->'sms'->>0 WHERE id = p_personnel;
  END IF;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (NULL, '', 'agency_worker_onboarding_submitted', 'personnel', p_personnel, true, jsonb_build_object('vendor_id', vid, 'text_consent', v_text, 'language', v_lang, 'employer_ack_version', v_ack_version));
  RETURN jsonb_build_object('ok', true, 'form', public.agency_worker_form(p_personnel));
END $fn$;

REVOKE ALL ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) TO service_role;