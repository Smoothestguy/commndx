-- Phase 15, part 2 (NOT APPLIED: waits on the migration-history repair). Apply right before publishing:
-- the live site calls the old 29-argument form until the new build is live, and that call is refused from then on.
-- ===== Items 1 + 14: onboarding completion needs the verified device; the old overloads go away =====
-- TODO in the same migration: give onboarding_sms_consent(p_record => true) and record_onboarding_contact_verification
-- the same p_devices check (they are the other token-only writes on the onboarding page).
DROP FUNCTION IF EXISTS public.complete_personnel_onboarding(text, uuid, text, text, text, text, date, text, text, text, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, text, boolean, text, jsonb);
DROP FUNCTION IF EXISTS public.complete_personnel_onboarding(text, uuid, text, text, text, text, date, text, text, text, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, text, boolean, text, jsonb, text);
CREATE FUNCTION public.complete_personnel_onboarding(p_token text, p_personnel_id uuid, p_first_name text, p_last_name text, p_email text, p_phone text DEFAULT NULL::text, p_date_of_birth date DEFAULT NULL::date, p_photo_url text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_state text DEFAULT NULL::text, p_zip text DEFAULT NULL::text, p_ssn_full text DEFAULT NULL::text, p_citizenship_status text DEFAULT NULL::text, p_immigration_status text DEFAULT NULL::text, p_emergency_contacts jsonb DEFAULT '[]'::jsonb, p_bank_name text DEFAULT NULL::text, p_bank_account_type text DEFAULT NULL::text, p_bank_routing_number text DEFAULT NULL::text, p_bank_account_number text DEFAULT NULL::text, p_direct_deposit_signature text DEFAULT NULL::text, p_tax_classification text DEFAULT NULL::text, p_tax_ein text DEFAULT NULL::text, p_tax_business_name text DEFAULT NULL::text, p_w9_signature text DEFAULT NULL::text, p_w9_certification boolean DEFAULT false, p_ica_signature text DEFAULT NULL::text, p_documents jsonb DEFAULT '[]'::jsonb, p_itin text DEFAULT NULL::text, p_devices text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_token_record RECORD;
  v_contact jsonb;
  v_document jsonb;
  v_current_time timestamptz := now();
  v_ssn_last_four TEXT;
  v_name_on_return TEXT;
  v_link jsonb;
  v_phone text;
  v_email text;
BEGIN
  SELECT * INTO v_token_record
  FROM personnel_onboarding_tokens
  WHERE token = p_token
    AND personnel_id = p_personnel_id
    AND used_at IS NULL
    AND revoked_at IS NULL
    AND expires_at > now();

  IF v_token_record IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid, expired, revoked, or already used token');
  END IF;

  -- A link alone is never enough: this device must have passed the code step for the contact on file,
  -- by the same rule as onboarding_link_open. A signed-in admin or manager may finish it for a worker.
  IF NOT (auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) THEN
    v_link := public.validate_onboarding_token(p_token);
    v_phone := public.normalize_phone(v_link->'personnel'->>'phone');
    IF v_phone IS NOT NULL AND v_phone !~ '^[0-9]{10}$' THEN v_phone := NULL; END IF;
    v_email := lower(btrim(COALESCE(v_link->'personnel'->>'email', '')));
    IF v_email = '' OR v_email LIKE '%@no-email.%' OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN v_email := NULL; END IF;
    IF NOT public._link_device_ok(array_remove(ARRAY[v_phone, v_email], NULL), p_devices) THEN
      RETURN jsonb_build_object('success', false, 'code', 'device_required',
        'error', 'For your security, enter the code we send you before finishing. Reload this page to get a new code.');
    END IF;
  END IF;

  IF (COALESCE(p_bank_name, p_bank_account_number, p_bank_routing_number) IS NOT NULL)
     AND (p_direct_deposit_signature IS NULL OR length(btrim(p_direct_deposit_signature)) = 0) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Direct Deposit signature is required');
  END IF;
  IF (COALESCE(p_tax_classification, p_ssn_full, p_tax_ein) IS NOT NULL)
     AND (p_w9_signature IS NULL OR length(btrim(p_w9_signature)) = 0) THEN
    RETURN jsonb_build_object('success', false, 'error', 'W-9 signature is required');
  END IF;
  IF p_ica_signature IS NULL OR length(btrim(p_ica_signature)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Independent Contractor Agreement signature is required');
  END IF;

  IF p_ssn_full IS NOT NULL AND length(p_ssn_full) >= 4 THEN
    v_ssn_last_four := right(p_ssn_full, 4);
  END IF;

  v_name_on_return := p_first_name || ' ' || p_last_name;

  UPDATE personnel SET
    first_name = p_first_name,
    last_name = p_last_name,
    email = p_email,
    phone = COALESCE(p_phone, phone),
    date_of_birth = COALESCE(p_date_of_birth, date_of_birth),
    photo_url = COALESCE(p_photo_url, photo_url),
    address = COALESCE(p_address, address),
    city = COALESCE(p_city, city),
    state = COALESCE(p_state, state),
    zip = COALESCE(p_zip, zip),
    ssn_full = NULL,
    ssn_encrypted = CASE WHEN NULLIF(btrim(p_ssn_full), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_ssn_full)) ELSE ssn_encrypted END,
    ssn_last_four = COALESCE(v_ssn_last_four, ssn_last_four),
    itin = NULL,
    itin_encrypted = CASE WHEN NULLIF(btrim(p_itin), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_itin)) ELSE itin_encrypted END,
    citizenship_status = COALESCE(p_citizenship_status, citizenship_status),
    immigration_status = COALESCE(p_immigration_status, immigration_status),
    bank_name = COALESCE(p_bank_name, bank_name),
    bank_account_type = COALESCE(p_bank_account_type, bank_account_type),
    bank_routing_number = NULL,
    bank_routing_number_encrypted = CASE WHEN NULLIF(btrim(p_bank_routing_number), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_bank_routing_number)) ELSE bank_routing_number_encrypted END,
    bank_account_number = NULL,
    bank_account_number_encrypted = CASE WHEN NULLIF(btrim(p_bank_account_number), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_bank_account_number)) ELSE bank_account_number_encrypted END,
    bank_account_last4 = CASE WHEN NULLIF(btrim(p_bank_account_number), '') IS NOT NULL THEN right(btrim(p_bank_account_number), 4) ELSE bank_account_last4 END,
    banking_info_updated_at = CASE WHEN NULLIF(btrim(p_bank_account_number), '') IS NOT NULL OR NULLIF(btrim(p_bank_routing_number), '') IS NOT NULL THEN v_current_time ELSE banking_info_updated_at END,
    direct_deposit_signature = COALESCE(p_direct_deposit_signature, direct_deposit_signature),
    direct_deposit_signed_at = CASE WHEN p_direct_deposit_signature IS NOT NULL THEN v_current_time ELSE direct_deposit_signed_at END,
    tax_classification = COALESCE(p_tax_classification, tax_classification),
    tax_ein = COALESCE(p_tax_ein, tax_ein),
    tax_business_name = COALESCE(p_tax_business_name, tax_business_name),
    w9_signature = COALESCE(p_w9_signature, w9_signature),
    w9_certification = COALESCE(p_w9_certification, w9_certification),
    w9_signed_at = CASE WHEN p_w9_signature IS NOT NULL THEN v_current_time ELSE w9_signed_at END,
    ica_signature = COALESCE(p_ica_signature, ica_signature),
    ica_signed_at = CASE WHEN p_ica_signature IS NOT NULL THEN v_current_time ELSE ica_signed_at END,
    onboarding_status = 'completed',
    onboarding_completed_at = v_current_time,
    updated_at = v_current_time
  WHERE id = p_personnel_id;

  DELETE FROM emergency_contacts WHERE personnel_id = p_personnel_id;

  FOR v_contact IN SELECT * FROM jsonb_array_elements(p_emergency_contacts)
  LOOP
    INSERT INTO emergency_contacts (personnel_id, contact_name, relationship, phone, email, is_primary)
    VALUES (p_personnel_id, v_contact->>'name', v_contact->>'relationship', v_contact->>'phone', v_contact->>'email', COALESCE((v_contact->>'is_primary')::boolean, false));
  END LOOP;

  FOR v_document IN SELECT * FROM jsonb_array_elements(p_documents)
  LOOP
    INSERT INTO personnel_documents (personnel_id, document_type, file_name, file_path, file_type, file_size, uploaded_at)
    VALUES (p_personnel_id, v_document->>'type', v_document->>'name', v_document->>'path', v_document->>'fileType', COALESCE((v_document->>'fileSize')::bigint, 0), v_current_time);
  END LOOP;

  DELETE FROM personnel_w9_forms WHERE personnel_id = p_personnel_id;

  IF p_w9_signature IS NOT NULL AND p_tax_classification IS NOT NULL THEN
    INSERT INTO personnel_w9_forms (
      personnel_id, name_on_return, business_name, federal_tax_classification,
      address, city, state, zip, tin_type, ein, signature_data, signature_date,
      certified_us_person, certified_correct_tin, certified_not_subject_backup_withholding,
      certified_fatca_exempt, status, created_at, updated_at
    ) VALUES (
      p_personnel_id, v_name_on_return, p_tax_business_name, p_tax_classification,
      COALESCE(p_address, ''), COALESCE(p_city, ''), COALESCE(p_state, ''), COALESCE(p_zip, ''),
      CASE WHEN p_tax_ein IS NOT NULL AND p_tax_ein != '' THEN 'ein'
           WHEN p_itin IS NOT NULL AND p_itin != '' THEN 'itin'
           ELSE 'ssn' END,
      p_tax_ein, p_w9_signature, v_current_time::date,
      true, p_w9_certification, true, false, 'completed', v_current_time, v_current_time
    );
  END IF;

  UPDATE personnel_onboarding_tokens SET used_at = v_current_time WHERE id = v_token_record.id;

  RETURN jsonb_build_object('success', true, 'message', 'Onboarding completed successfully');
END;
$function$;
REVOKE ALL ON FUNCTION public.complete_personnel_onboarding(text, uuid, text, text, text, text, date, text, text, text, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, text, boolean, text, jsonb, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_personnel_onboarding(text, uuid, text, text, text, text, date, text, text, text, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, text, boolean, text, jsonb, text, text[]) TO anon, authenticated, service_role;

-- ===== Item 13: one uniform answer + a per-address limit =====
CREATE TABLE public.request_limits (
  bucket text NOT NULL,
  key_hash text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_limits_lookup_idx ON public.request_limits (bucket, key_hash, at DESC);
GRANT ALL ON public.request_limits TO service_role;
ALTER TABLE public.request_limits ENABLE ROW LEVEL SECURITY;
-- No policies: only SECURITY DEFINER functions and the service role touch it.

CREATE FUNCTION public._rate_limit_hit(p_bucket text, p_max integer, p_window interval)
 RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_ip text; v_key text; v_count int;
BEGIN
  v_ip := btrim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1));
  IF v_ip = '' THEN RETURN false; END IF;  -- not an API request (or no address): nothing to key on
  v_key := encode(sha256(convert_to(v_ip, 'UTF8')), 'hex');
  DELETE FROM request_limits WHERE bucket = p_bucket AND key_hash = v_key AND at < now() - greatest(p_window, interval '1 day');
  SELECT count(*) INTO v_count FROM request_limits WHERE bucket = p_bucket AND key_hash = v_key AND at > now() - p_window;
  IF v_count >= p_max THEN RETURN true; END IF;
  INSERT INTO request_limits (bucket, key_hash) VALUES (p_bucket, v_key);
  RETURN false;
END $function$;
REVOKE ALL ON FUNCTION public._rate_limit_hit(text, integer, interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._rate_limit_hit(text, integer, interval) TO service_role;

-- Always answers true: whether a phone or email is on file is learned only after the texted code
-- (lookup-applicant with a verified proof). 30 checks per hour per address; beyond that the call is refused.
CREATE OR REPLACE FUNCTION public.check_returning_contact(_contact text)
 RETURNS boolean
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF public._rate_limit_hit('check_returning_contact', 30, interval '1 hour') THEN
    RAISE EXCEPTION 'Too many attempts. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.check_returning_contact(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_returning_contact(text) TO anon, authenticated, service_role;

-- ===== Item 10: live updates only for the three conversation tables =====
ALTER PUBLICATION supabase_realtime DROP TABLE public.typing_indicators, public.vendor_bill_attachments, public.messages, public.admin_notifications, public.audit_logs;
