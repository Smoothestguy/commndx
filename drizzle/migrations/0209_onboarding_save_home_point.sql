CREATE OR REPLACE FUNCTION public.complete_personnel_onboarding_saved(p_args jsonb, p_devices text[], p_use_saved text[] DEFAULT '{}'::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  a jsonb := COALESCE(p_args, '{}'::jsonb);
  u text[] := COALESCE(p_use_saved, '{}'::text[]);
  v_person uuid := public._onboarding_draft_person(a->>'p_token', p_devices);
  d public.onboarding_drafts%ROWTYPE;
  v_result jsonb;
  v_lat double precision;
  v_lng double precision;
  v_source text;
BEGIN
  IF v_person IS NULL OR v_person IS DISTINCT FROM NULLIF(a->>'p_personnel_id', '')::uuid THEN
    RETURN jsonb_build_object('success', false, 'code', 'device_required',
      'error', 'For your security, enter the code we send you before finishing. Reload this page to get a new code.');
  END IF;
  SELECT * INTO d FROM public.onboarding_drafts WHERE personnel_id = v_person;
  v_result := public.complete_personnel_onboarding(
    p_token := a->>'p_token', p_personnel_id := v_person,
    p_first_name := a->>'p_first_name', p_last_name := a->>'p_last_name', p_email := a->>'p_email', p_phone := a->>'p_phone',
    p_date_of_birth := NULLIF(a->>'p_date_of_birth', '')::date, p_photo_url := a->>'p_photo_url',
    p_address := a->>'p_address', p_city := a->>'p_city', p_state := a->>'p_state', p_zip := a->>'p_zip',
    p_ssn_full := COALESCE(NULLIF(a->>'p_ssn_full', ''), CASE WHEN 'ssn' = ANY (u) THEN private.decrypt_sensitive(d.ssn_encrypted) END),
    p_citizenship_status := a->>'p_citizenship_status', p_immigration_status := a->>'p_immigration_status',
    p_emergency_contacts := COALESCE(a->'p_emergency_contacts', '[]'::jsonb),
    p_bank_name := a->>'p_bank_name', p_bank_account_type := a->>'p_bank_account_type',
    p_bank_routing_number := COALESCE(NULLIF(a->>'p_bank_routing_number', ''), CASE WHEN 'routing' = ANY (u) THEN private.decrypt_sensitive(d.bank_routing_encrypted) END),
    p_bank_account_number := COALESCE(NULLIF(a->>'p_bank_account_number', ''), CASE WHEN 'account' = ANY (u) THEN private.decrypt_sensitive(d.bank_account_encrypted) END),
    p_direct_deposit_signature := COALESCE(NULLIF(a->>'p_direct_deposit_signature', ''), CASE WHEN 'dd' = ANY (u) THEN d.dd_signature END),
    p_tax_classification := a->>'p_tax_classification',
    p_tax_ein := COALESCE(NULLIF(a->>'p_tax_ein', ''), CASE WHEN 'ein' = ANY (u) THEN private.decrypt_sensitive(d.ein_encrypted) END),
    p_tax_business_name := a->>'p_tax_business_name',
    p_w9_signature := COALESCE(NULLIF(a->>'p_w9_signature', ''), CASE WHEN 'w9' = ANY (u) THEN d.w9_signature END),
    p_w9_certification := COALESCE((a->>'p_w9_certification')::boolean, false),
    p_ica_signature := COALESCE(NULLIF(a->>'p_ica_signature', ''), CASE WHEN 'ica' = ANY (u) THEN d.ica_signature END),
    p_documents := COALESCE(a->'p_documents', '[]'::jsonb),
    p_itin := COALESCE(NULLIF(a->>'p_itin', ''), CASE WHEN 'itin' = ANY (u) THEN private.decrypt_sensitive(d.itin_encrypted) END),
    p_devices := p_devices);

  -- Home map point found on the Address step (Census match or picked suggestion). Never stops a finished onboarding.
  IF COALESCE(v_result->>'success', '') = 'true' AND jsonb_typeof(a->'p_home') = 'object' THEN
    BEGIN
      IF jsonb_typeof(a->'p_home'->'lat') = 'number' AND jsonb_typeof(a->'p_home'->'lng') = 'number' THEN
        v_lat := (a->'p_home'->>'lat')::double precision;
        v_lng := (a->'p_home'->>'lng')::double precision;
        v_source := CASE a->'p_home'->>'source' WHEN 'census' THEN 'census_onboarding' WHEN 'mapbox' THEN 'mapbox_onboarding' END;
        IF v_source IS NOT NULL AND v_lat BETWEEN 17 AND 72 AND v_lng BETWEEN -180 AND -64 THEN
          UPDATE public.personnel
             SET home_lat = v_lat, home_lng = v_lng, geocoded_at = now(), geocode_source = v_source, is_geocodable = true
           WHERE id = v_person;
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'onboarding home point not saved: %', SQLERRM;
    END;
  END IF;
  RETURN v_result;
END $function$;