DROP FUNCTION IF EXISTS public.onboarding_sms_consent(text, uuid, boolean);

CREATE FUNCTION public.onboarding_sms_consent(p_token text, p_personnel_id uuid, p_record boolean DEFAULT false, p_devices text[] DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p record; a record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.personnel_onboarding_tokens t
                  WHERE t.token = p_token AND t.personnel_id = p_personnel_id AND t.used_at IS NULL AND t.expires_at > now()) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;
  SELECT id, applicant_id, phone, sms_consent_at, sms_consent_version INTO p FROM public.personnel WHERE id = p_personnel_id;
  SELECT sms_consent_at, sms_consent_version, sms_opted_out, phone INTO a FROM public.applicants WHERE id = p.applicant_id;
  IF p_record AND p.sms_consent_at IS NULL THEN
    -- A forwarded link alone cannot record consent: this device must have entered the code sent to the contact on file.
    IF public.onboarding_link_open(p_token, p_devices)->>'status' IS DISTINCT FROM 'valid' THEN
      RETURN jsonb_build_object('valid', true, 'on_file', false, 'locked', true);
    END IF;
    IF a.sms_consent_at IS NOT NULL AND NOT COALESCE(a.sms_opted_out, false)
       AND public.normalize_phone(a.phone) = public.normalize_phone(p.phone) THEN
      UPDATE public.personnel SET sms_consent_at = a.sms_consent_at, sms_consent_version = a.sms_consent_version, sms_opted_out = false WHERE id = p.id;
    ELSE
      UPDATE public.personnel SET sms_consent_at = now(), sms_consent_version = 'sms_onboarding_v1', sms_opted_out = false WHERE id = p.id;
    END IF;
    RETURN jsonb_build_object('valid', true, 'on_file', true);
  END IF;
  RETURN jsonb_build_object('valid', true, 'on_file',
    p.sms_consent_at IS NOT NULL
    OR COALESCE(a.sms_consent_at IS NOT NULL AND NOT COALESCE(a.sms_opted_out, false) AND public.normalize_phone(a.phone) = public.normalize_phone(p.phone), false));
END $function$;

REVOKE ALL ON FUNCTION public.onboarding_sms_consent(text, uuid, boolean, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.onboarding_sms_consent(text, uuid, boolean, text[]) TO anon, authenticated, service_role;