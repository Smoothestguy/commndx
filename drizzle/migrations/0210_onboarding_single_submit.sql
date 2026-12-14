-- Double onboarding submits: the link row is locked while a submit runs, documents are saved once,
-- and the "Onboarding Complete" notice is written once per worker within a time window.
-- Everything else in complete_personnel_onboarding is unchanged.

CREATE OR REPLACE FUNCTION public.complete_personnel_onboarding(p_token text, p_personnel_id uuid, p_first_name text, p_last_name text, p_email text, p_phone text DEFAULT NULL::text, p_date_of_birth date DEFAULT NULL::date, p_photo_url text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_state text DEFAULT NULL::text, p_zip text DEFAULT NULL::text, p_ssn_full text DEFAULT NULL::text, p_citizenship_status text DEFAULT NULL::text, p_immigration_status text DEFAULT NULL::text, p_emergency_contacts jsonb DEFAULT '[]'::jsonb, p_bank_name text DEFAULT NULL::text, p_bank_account_type text DEFAULT NULL::text, p_bank_routing_number text DEFAULT NULL::text, p_bank_account_number text DEFAULT NULL::text, p_direct_deposit_signature text DEFAULT NULL::text, p_tax_classification text DEFAULT NULL::text, p_tax_ein text DEFAULT NULL::text, p_tax_business_name text DEFAULT NULL::text, p_w9_signature text DEFAULT NULL::text, p_w9_certification boolean DEFAULT false, p_ica_signature text DEFAULT NULL::text, p_documents jsonb DEFAULT '[]'::jsonb, p_itin text DEFAULT NULL::text, p_devices text[] DEFAULT NULL::text[])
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
    AND expires_at > now()
  FOR UPDATE;  -- a second submit waits here, then finds the link already used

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

  -- Each file is saved once: repeats inside the same submit and files this worker already has are skipped.
  FOR v_document IN
    SELECT DISTINCT ON (t.doc->>'type', t.doc->>'path') t.doc
    FROM jsonb_array_elements(p_documents) WITH ORDINALITY AS t(doc, ord)
    WHERE NOT EXISTS (SELECT 1 FROM personnel_documents pd WHERE pd.personnel_id = p_personnel_id AND pd.file_path = t.doc->>'path')
    ORDER BY t.doc->>'type', t.doc->>'path', t.ord
  LOOP
    -- Photo readability check from the upload step: only allow-listed words are kept, never anything read off the card.
    INSERT INTO personnel_documents (personnel_id, document_type, file_name, file_path, file_type, file_size, uploaded_at,
      ai_verified, ai_verification_confidence, ai_verification_result, ai_verified_at)
    VALUES (p_personnel_id, v_document->>'type', v_document->>'name', v_document->>'path', v_document->>'fileType', COALESCE((v_document->>'fileSize')::bigint, 0), v_current_time,
      CASE v_document->'check'->>'status' WHEN 'passed' THEN true WHEN 'unclear' THEN false END,
      CASE WHEN v_document->'check'->>'confidence' IN ('high', 'medium', 'low') THEN v_document->'check'->>'confidence' END,
      CASE WHEN v_document->'check'->>'status' IN ('passed', 'unclear', 'not_checked') THEN jsonb_build_object(
        'status', v_document->'check'->>'status',
        'reasons', COALESCE((SELECT jsonb_agg(r) FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(v_document->'check'->'reasons') = 'array' THEN v_document->'check'->'reasons' ELSE '[]'::jsonb END) r
          WHERE r IN ('glare', 'blurry', 'cut_off', 'too_far', 'too_dark', 'unreadable', 'wrong_document', 'not_accepted')), '[]'::jsonb),
        'unreadable', COALESCE((SELECT jsonb_agg(f) FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(v_document->'check'->'unreadable') = 'array' THEN v_document->'check'->'unreadable' ELSE '[]'::jsonb END) f
          WHERE f IN ('name', 'date_of_birth', 'id_number', 'expiration_date', 'number')), '[]'::jsonb),
        'attempts', CASE WHEN v_document->'check'->>'attempts' ~ '^[0-9]{1,2}$' THEN (v_document->'check'->>'attempts')::int END) END,
      CASE WHEN v_document->'check'->>'status' IN ('passed', 'unclear') THEN v_current_time END);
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

CREATE INDEX IF NOT EXISTS idx_admin_notifications_related_type
  ON public.admin_notifications (related_id, notification_type, created_at DESC);

-- Writes a batch of staff notices only when none of the same type exists for the same record in the last p_minutes.
-- The lock makes two simultaneous calls take turns, so only the first one writes.
CREATE OR REPLACE FUNCTION public.admin_notify_once(p_type text, p_related_id uuid, p_minutes integer, p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_type IS NULL OR p_related_id IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RETURN 0;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('admin_notify_once:' || p_type || ':' || p_related_id::text, 0));
  IF EXISTS (
    SELECT 1 FROM admin_notifications n
    WHERE n.related_id = p_related_id AND n.notification_type = p_type
      AND n.created_at > now() - make_interval(mins => GREATEST(COALESCE(p_minutes, 10), 1))
  ) THEN
    RETURN 0;
  END IF;
  INSERT INTO admin_notifications (user_id, title, message, notification_type, link_url, related_id, metadata, is_read, priority, group_key, escalation_count, count)
  SELECT DISTINCT ON (r.user_id) r.user_id, r.title, r.message, p_type, r.link_url, p_related_id, COALESCE(r.metadata, '{}'::jsonb), false,
         COALESCE(r.priority, 'normal'), r.group_key, 0, 1
  FROM jsonb_to_recordset(p_rows) AS r(user_id uuid, title text, message text, link_url text, metadata jsonb, priority text, group_key text)
  WHERE r.user_id IS NOT NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END
$fn$;

REVOKE ALL ON FUNCTION public.admin_notify_once(text, uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_notify_once(text, uuid, integer, jsonb) TO service_role;

-- Checked on a throwaway copy of the table (dropped when this change finishes); real notifications are never touched.
DO $check$
DECLARE
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_rows jsonb := jsonb_build_array(
    jsonb_build_object('user_id', gen_random_uuid(), 'title', 't', 'message', 'm'),
    jsonb_build_object('user_id', gen_random_uuid(), 'title', 't', 'message', 'm'));
BEGIN
  CREATE TEMP TABLE admin_notifications (LIKE public.admin_notifications INCLUDING DEFAULTS) ON COMMIT DROP;
  IF to_regclass('admin_notifications') IS DISTINCT FROM to_regclass('pg_temp.admin_notifications') THEN
    RAISE EXCEPTION 'notice check: throwaway table is not the one in use';
  END IF;
  IF public.admin_notify_once('onboarding_complete', v_a, 10, v_rows) <> 2 THEN RAISE EXCEPTION 'notice check 1: first call must write'; END IF;
  IF public.admin_notify_once('onboarding_complete', v_a, 10, v_rows) <> 0 THEN RAISE EXCEPTION 'notice check 2: repeat must write nothing'; END IF;
  IF public.admin_notify_once('onboarding_complete', v_b, 10, v_rows) <> 2 THEN RAISE EXCEPTION 'notice check 3: another worker must write'; END IF;
  IF public.admin_notify_once('onboarding_started', v_a, 10, v_rows) <> 2 THEN RAISE EXCEPTION 'notice check 4: another type must write'; END IF;
  UPDATE admin_notifications SET created_at = now() - interval '11 minutes' WHERE related_id = v_a;
  IF public.admin_notify_once('onboarding_complete', v_a, 10, v_rows) <> 2 THEN RAISE EXCEPTION 'notice check 5: after the window it must write again'; END IF;
  IF (SELECT count(*) FROM admin_notifications) <> 8 THEN RAISE EXCEPTION 'notice check 6: unexpected row count'; END IF;
  DROP TABLE admin_notifications;
END
$check$;
