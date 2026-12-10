SET LOCAL lock_timeout = '5s';

-- PHASE 1 SECURITY: encrypt plaintext SSN / ITIN / bank numbers at rest.
-- Same key and pgp_sym_encrypt pattern as the existing banking columns.
-- Nothing is deleted: plaintext is nulled only after every value is proven to decrypt back exactly.

-- 1. Encrypt/decrypt helpers (private schema, never callable by clients) -------------------------
CREATE OR REPLACE FUNCTION private.encrypt_sensitive(p_value text)
RETURNS bytea
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, extensions
AS $fn$
DECLARE v_key text;
BEGIN
  IF p_value IS NULL THEN RETURN NULL; END IF;
  v_key := private._banking_key();
  IF v_key IS NULL OR length(v_key) = 0 THEN
    RAISE EXCEPTION 'Encryption key unavailable; refusing to store sensitive value';
  END IF;
  RETURN extensions.pgp_sym_encrypt(p_value, v_key);
END;
$fn$;

CREATE OR REPLACE FUNCTION private.decrypt_sensitive(p_value bytea)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = private, extensions
AS $fn$
DECLARE v_key text;
BEGIN
  IF p_value IS NULL THEN RETURN NULL; END IF;
  v_key := private._banking_key();
  IF v_key IS NULL OR length(v_key) = 0 THEN
    RAISE EXCEPTION 'Encryption key unavailable';
  END IF;
  RETURN extensions.pgp_sym_decrypt(p_value, v_key);
END;
$fn$;

REVOKE ALL ON FUNCTION private.encrypt_sensitive(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.decrypt_sensitive(bytea) FROM PUBLIC, anon, authenticated;

-- 2. Encrypted columns ---------------------------------------------------------------------------
ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS ssn_encrypted  bytea,
  ADD COLUMN IF NOT EXISTS itin_encrypted bytea;
ALTER TABLE public.personnel_registrations
  ADD COLUMN IF NOT EXISTS ssn_encrypted bytea;

COMMENT ON COLUMN public.personnel.ssn_full IS 'DEPRECATED: always NULL. Value lives encrypted in ssn_encrypted; read via get_personnel_tax_identity().';
COMMENT ON COLUMN public.personnel.itin IS 'DEPRECATED: always NULL. Value lives encrypted in itin_encrypted; read via get_personnel_tax_identity().';
COMMENT ON COLUMN public.personnel.bank_account_number IS 'DEPRECATED: always NULL. Value lives encrypted in bank_account_number_encrypted; read via admin_get_personnel_banking().';
COMMENT ON COLUMN public.personnel.bank_routing_number IS 'DEPRECATED: always NULL. Value lives encrypted in bank_routing_number_encrypted; read via admin_get_personnel_banking().';
COMMENT ON COLUMN public.personnel_registrations.ssn_full IS 'DEPRECATED: always NULL. Value lives encrypted in ssn_encrypted.';

-- 3. Backfill (plaintext is authoritative wherever it exists; updated_at is left untouched) ------
ALTER TABLE public.personnel DISABLE TRIGGER update_personnel_updated_at;
ALTER TABLE public.personnel_registrations DISABLE TRIGGER update_personnel_registrations_updated_at;

UPDATE public.personnel
   SET ssn_encrypted = private.encrypt_sensitive(btrim(ssn_full)),
       ssn_last_four = COALESCE(NULLIF(btrim(ssn_last_four), ''), right(regexp_replace(ssn_full, '\D', '', 'g'), 4))
 WHERE NULLIF(btrim(ssn_full), '') IS NOT NULL
   AND ssn_encrypted IS NULL;

UPDATE public.personnel
   SET itin_encrypted = private.encrypt_sensitive(btrim(itin))
 WHERE NULLIF(btrim(itin), '') IS NOT NULL
   AND itin_encrypted IS NULL;

-- Also repairs ciphertext left stale by a later plaintext-only write.
UPDATE public.personnel
   SET bank_routing_number_encrypted = private.encrypt_sensitive(btrim(bank_routing_number))
 WHERE NULLIF(btrim(bank_routing_number), '') IS NOT NULL
   AND (bank_routing_number_encrypted IS NULL
        OR private.decrypt_sensitive(bank_routing_number_encrypted) IS DISTINCT FROM btrim(bank_routing_number));

UPDATE public.personnel
   SET bank_account_number_encrypted = private.encrypt_sensitive(btrim(bank_account_number)),
       bank_account_last4 = right(btrim(bank_account_number), 4)
 WHERE NULLIF(btrim(bank_account_number), '') IS NOT NULL
   AND (bank_account_number_encrypted IS NULL
        OR private.decrypt_sensitive(bank_account_number_encrypted) IS DISTINCT FROM btrim(bank_account_number)
        OR bank_account_last4 IS DISTINCT FROM right(btrim(bank_account_number), 4));

UPDATE public.personnel_registrations
   SET ssn_encrypted = private.encrypt_sensitive(btrim(ssn_full)),
       ssn_last_four = COALESCE(NULLIF(btrim(ssn_last_four), ''), right(regexp_replace(ssn_full, '\D', '', 'g'), 4))
 WHERE NULLIF(btrim(ssn_full), '') IS NOT NULL
   AND ssn_encrypted IS NULL;

-- 4. Verify every plaintext value round-trips; abort the whole migration on any mismatch ---------
DO $verify$
DECLARE v_bad bigint;
BEGIN
  SELECT count(*) INTO v_bad FROM public.personnel
   WHERE (NULLIF(btrim(ssn_full), '') IS NOT NULL
          AND private.decrypt_sensitive(ssn_encrypted) IS DISTINCT FROM btrim(ssn_full))
      OR (NULLIF(btrim(itin), '') IS NOT NULL
          AND private.decrypt_sensitive(itin_encrypted) IS DISTINCT FROM btrim(itin))
      OR (NULLIF(btrim(bank_routing_number), '') IS NOT NULL
          AND private.decrypt_sensitive(bank_routing_number_encrypted) IS DISTINCT FROM btrim(bank_routing_number))
      OR (NULLIF(btrim(bank_account_number), '') IS NOT NULL
          AND private.decrypt_sensitive(bank_account_number_encrypted) IS DISTINCT FROM btrim(bank_account_number))
      OR (NULLIF(btrim(ssn_full), '') IS NOT NULL
          AND ssn_last_four IS DISTINCT FROM right(regexp_replace(ssn_full, '\D', '', 'g'), 4))
      OR (NULLIF(btrim(bank_account_number), '') IS NOT NULL
          AND bank_account_last4 IS DISTINCT FROM right(btrim(bank_account_number), 4));
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'Encryption verification failed for % personnel row(s); nothing was cleared', v_bad;
  END IF;
  SELECT count(*) INTO v_bad FROM public.personnel_registrations
   WHERE NULLIF(btrim(ssn_full), '') IS NOT NULL
     AND private.decrypt_sensitive(ssn_encrypted) IS DISTINCT FROM btrim(ssn_full);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'Encryption verification failed for % registration row(s); nothing was cleared', v_bad;
  END IF;
END;
$verify$;

-- 5. Only now clear the plaintext ---------------------------------------------------------------
UPDATE public.personnel
   SET ssn_full = NULL, itin = NULL, bank_routing_number = NULL, bank_account_number = NULL
 WHERE ssn_full IS NOT NULL OR itin IS NOT NULL
    OR bank_routing_number IS NOT NULL OR bank_account_number IS NOT NULL;
UPDATE public.personnel_registrations SET ssn_full = NULL WHERE ssn_full IS NOT NULL;

ALTER TABLE public.personnel ENABLE TRIGGER update_personnel_updated_at;
ALTER TABLE public.personnel_registrations ENABLE TRIGGER update_personnel_registrations_updated_at;

-- 6. Safety net: any writer that still sends plaintext gets it encrypted and cleared -------------
-- A NULL or blank plaintext write never clears an existing encrypted value.
CREATE OR REPLACE FUNCTION public.encrypt_personnel_sensitive()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v text;
BEGIN
  IF NEW.ssn_full IS NOT NULL THEN
    v := btrim(NEW.ssn_full);
    IF v <> '' THEN
      NEW.ssn_encrypted := private.encrypt_sensitive(v);
      IF length(regexp_replace(v, '\D', '', 'g')) >= 4 THEN
        NEW.ssn_last_four := right(regexp_replace(v, '\D', '', 'g'), 4);
      END IF;
    END IF;
    NEW.ssn_full := NULL;
  END IF;
  IF NEW.itin IS NOT NULL THEN
    v := btrim(NEW.itin);
    IF v <> '' THEN NEW.itin_encrypted := private.encrypt_sensitive(v); END IF;
    NEW.itin := NULL;
  END IF;
  IF NEW.bank_routing_number IS NOT NULL THEN
    v := btrim(NEW.bank_routing_number);
    IF v <> '' THEN NEW.bank_routing_number_encrypted := private.encrypt_sensitive(v); END IF;
    NEW.bank_routing_number := NULL;
  END IF;
  IF NEW.bank_account_number IS NOT NULL THEN
    v := btrim(NEW.bank_account_number);
    IF v <> '' THEN
      NEW.bank_account_number_encrypted := private.encrypt_sensitive(v);
      NEW.bank_account_last4 := right(v, 4);
    END IF;
    NEW.bank_account_number := NULL;
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.encrypt_personnel_sensitive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_encrypt_sensitive ON public.personnel;
CREATE TRIGGER trg_encrypt_sensitive
  BEFORE INSERT OR UPDATE ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.encrypt_personnel_sensitive();

CREATE OR REPLACE FUNCTION public.encrypt_registration_sensitive()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v text;
BEGIN
  IF NEW.ssn_full IS NOT NULL THEN
    v := btrim(NEW.ssn_full);
    IF v <> '' THEN
      NEW.ssn_encrypted := private.encrypt_sensitive(v);
      IF length(regexp_replace(v, '\D', '', 'g')) >= 4 THEN
        NEW.ssn_last_four := right(regexp_replace(v, '\D', '', 'g'), 4);
      END IF;
    END IF;
    NEW.ssn_full := NULL;
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.encrypt_registration_sensitive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_encrypt_sensitive ON public.personnel_registrations;
CREATE TRIGGER trg_encrypt_sensitive
  BEFORE INSERT OR UPDATE ON public.personnel_registrations
  FOR EACH ROW EXECUTE FUNCTION public.encrypt_registration_sensitive();

-- 7. Column-level read revokes ------------------------------------------------------------------
-- Effective for anon (column grants only). NOTE: authenticated still holds table-wide SELECT,
-- which overrides these until every `select *` on personnel is replaced by explicit column lists.
REVOKE SELECT (ssn_full, itin, bank_routing_number, bank_account_number,
               ssn_encrypted, itin_encrypted, bank_routing_number_encrypted, bank_account_number_encrypted)
  ON public.personnel FROM anon, authenticated;
REVOKE SELECT (ssn_full, ssn_encrypted) ON public.personnel_registrations FROM anon, authenticated;

-- 8. Access log -----------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sensitive_data_access_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accessed_by     uuid,
  personnel_id    uuid,
  registration_id uuid,
  data_type       text NOT NULL,
  access_basis    text NOT NULL,
  purpose         text,
  accessed_at     timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sensitive_data_access_log TO authenticated;
GRANT ALL ON public.sensitive_data_access_log TO service_role;
ALTER TABLE public.sensitive_data_access_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can view sensitive data access log" ON public.sensitive_data_access_log;
CREATE POLICY "Admins can view sensitive data access log"
  ON public.sensitive_data_access_log FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE INDEX IF NOT EXISTS sensitive_data_access_log_personnel_idx
  ON public.sensitive_data_access_log (personnel_id, accessed_at DESC);
CREATE INDEX IF NOT EXISTS sensitive_data_access_log_actor_idx
  ON public.sensitive_data_access_log (accessed_by, accessed_at DESC);

-- 9. Read RPCs (admin, or the worker for their own record; every call logged) ---------------------
CREATE OR REPLACE FUNCTION public.get_personnel_tax_identity(p_personnel_id uuid, p_purpose text DEFAULT NULL)
RETURNS TABLE(ssn text, itin text, ssn_last_four text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_uid   uuid := auth.uid();
  v_owner uuid;
  v_basis text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT p.user_id INTO v_owner FROM public.personnel p WHERE p.id = p_personnel_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF public.has_role(v_uid, 'admin'::public.app_role) THEN
    v_basis := 'admin';
  ELSIF v_owner IS NOT NULL AND v_owner = v_uid THEN
    v_basis := 'self';
  ELSE
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.sensitive_data_access_log(accessed_by, personnel_id, data_type, access_basis, purpose)
  VALUES (v_uid, p_personnel_id, 'tax_identity', v_basis, left(p_purpose, 200));

  RETURN QUERY
  SELECT private.decrypt_sensitive(p.ssn_encrypted),
         private.decrypt_sensitive(p.itin_encrypted),
         p.ssn_last_four
    FROM public.personnel p
   WHERE p.id = p_personnel_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.get_personnel_tax_identity(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_personnel_tax_identity(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_get_personnel_banking(_personnel_id uuid)
RETURNS TABLE(
  bank_name text, bank_account_type text, bank_routing_number text,
  bank_account_number text, bank_account_last4 text, banking_info_updated_at timestamptz)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_uid   uuid := auth.uid();
  v_owner uuid;
  v_basis text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT p.user_id INTO v_owner FROM public.personnel p WHERE p.id = _personnel_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF public.has_role(v_uid, 'admin'::public.app_role) THEN
    v_basis := 'admin';
  ELSIF public.has_role(v_uid, 'accounting'::public.app_role) THEN
    v_basis := 'accounting';
  ELSIF v_owner IS NOT NULL AND v_owner = v_uid THEN
    v_basis := 'self';
  ELSE
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.sensitive_data_access_log(accessed_by, personnel_id, data_type, access_basis)
  VALUES (v_uid, _personnel_id, 'banking', v_basis);

  RETURN QUERY
  SELECT p.bank_name,
         p.bank_account_type,
         private.decrypt_sensitive(p.bank_routing_number_encrypted),
         private.decrypt_sensitive(p.bank_account_number_encrypted),
         p.bank_account_last4,
         p.banking_info_updated_at
    FROM public.personnel p
   WHERE p.id = _personnel_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_get_personnel_banking(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_personnel_banking(uuid) TO authenticated, service_role;

-- Server-only: registration approval needs the applicant's SSN to carry it onto the new record.
CREATE OR REPLACE FUNCTION public.get_registration_ssn(p_registration_id uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_ssn text;
BEGIN
  SELECT private.decrypt_sensitive(r.ssn_encrypted) INTO v_ssn
    FROM public.personnel_registrations r WHERE r.id = p_registration_id;
  INSERT INTO public.sensitive_data_access_log(accessed_by, registration_id, data_type, access_basis)
  VALUES (auth.uid(), p_registration_id, 'registration_ssn', 'service');
  RETURN v_ssn;
END;
$fn$;
REVOKE ALL ON FUNCTION public.get_registration_ssn(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_registration_ssn(uuid) TO service_role;

-- 10. Writers: encrypt directly, never store plaintext --------------------------------------------
CREATE OR REPLACE FUNCTION public.update_my_banking_info(
  _bank_name text, _account_type text, _routing text, _account text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_personnel_id uuid;
  v_email        text;
  v_last4        text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  IF _bank_name IS NULL OR length(btrim(_bank_name)) = 0 OR length(_bank_name) > 100 THEN
    RAISE EXCEPTION 'Bank name is required (max 100 characters)';
  END IF;
  IF _account_type IS NULL OR _account_type NOT IN ('checking','savings') THEN
    RAISE EXCEPTION 'Account type must be checking or savings';
  END IF;
  IF _routing IS NULL OR _routing !~ '^\d{9}$' THEN
    RAISE EXCEPTION 'Routing number must be exactly 9 digits';
  END IF;
  IF _account IS NULL OR _account !~ '^\d{4,17}$' THEN
    RAISE EXCEPTION 'Account number must be 4-17 digits';
  END IF;

  SELECT id INTO v_personnel_id FROM public.personnel WHERE user_id = auth.uid() LIMIT 1;
  IF v_personnel_id IS NULL THEN
    RAISE EXCEPTION 'No personnel record linked to this account';
  END IF;

  v_last4 := right(_account, 4);

  UPDATE public.personnel SET
    bank_name                     = btrim(_bank_name),
    bank_account_type             = _account_type,
    bank_routing_number_encrypted = private.encrypt_sensitive(_routing),
    bank_account_number_encrypted = private.encrypt_sensitive(_account),
    bank_routing_number           = NULL,
    bank_account_number           = NULL,
    bank_account_last4            = v_last4,
    banking_info_updated_at       = now(),
    banking_info_updated_by       = auth.uid(),
    updated_at                    = now()
   WHERE id = v_personnel_id;

  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.audit_logs(
    user_id, user_email, action_type, resource_type, resource_id, changes_after, success
  ) VALUES (
    auth.uid(), COALESCE(v_email, ''), 'update', 'personnel_banking', v_personnel_id,
    jsonb_build_object('bank_name', btrim(_bank_name), 'bank_account_type', _account_type, 'bank_account_last4', v_last4),
    true
  );

  RETURN jsonb_build_object('success', true, 'bank_account_last4', v_last4);
END;
$fn$;
REVOKE ALL ON FUNCTION public.update_my_banking_info(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_my_banking_info(text, text, text, text) TO authenticated, service_role;

-- Onboarding completion (both signatures) and the owner-approved onboarding transfer are patched
-- in place so the rest of their approved logic stays byte-identical. Each patch must match or abort.
DO $patch$
DECLARE
  r record;
  v_def text;
  v_new text;
  v_inject text := $i$s.ssn_full:=coalesce(nullif(s.ssn_full,''),private.decrypt_sensitive(s.ssn_encrypted)); s.itin:=coalesce(nullif(s.itin,''),private.decrypt_sensitive(s.itin_encrypted)); s.bank_account_number:=coalesce(nullif(s.bank_account_number,''),private.decrypt_sensitive(s.bank_account_number_encrypted)); s.bank_routing_number:=coalesce(nullif(s.bank_routing_number,''),private.decrypt_sensitive(s.bank_routing_number_encrypted)); t.ssn_full:=coalesce(nullif(t.ssn_full,''),private.decrypt_sensitive(t.ssn_encrypted)); t.itin:=coalesce(nullif(t.itin,''),private.decrypt_sensitive(t.itin_encrypted)); t.bank_account_number:=coalesce(nullif(t.bank_account_number,''),private.decrypt_sensitive(t.bank_account_number_encrypted)); t.bank_routing_number:=coalesce(nullif(t.bank_routing_number,''),private.decrypt_sensitive(t.bank_routing_number_encrypted)); sj:=to_jsonb(s);$i$;
  v_n int := 0;
BEGIN
  -- complete_personnel_onboarding (every overload)
  FOR r IN SELECT p.oid, pg_get_function_identity_arguments(p.oid) AS args
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'complete_personnel_onboarding' LOOP
    v_def := pg_get_functiondef(r.oid);
    IF position('ssn_full = COALESCE(p_ssn_full, ssn_full),' IN v_def) = 0
       OR position('bank_routing_number = COALESCE(p_bank_routing_number, bank_routing_number),' IN v_def) = 0
       OR position('bank_account_number = COALESCE(p_bank_account_number, bank_account_number),' IN v_def) = 0 THEN
      RAISE EXCEPTION 'complete_personnel_onboarding(%) no longer matches the expected text', r.args;
    END IF;
    v_new := replace(v_def, 'ssn_full = COALESCE(p_ssn_full, ssn_full),',
      $s$ssn_full = NULL,
    ssn_encrypted = CASE WHEN NULLIF(btrim(p_ssn_full), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_ssn_full)) ELSE ssn_encrypted END,$s$);
    v_new := replace(v_new, 'itin = COALESCE(p_itin, itin),',
      $s$itin = NULL,
    itin_encrypted = CASE WHEN NULLIF(btrim(p_itin), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_itin)) ELSE itin_encrypted END,$s$);
    v_new := replace(v_new, 'bank_routing_number = COALESCE(p_bank_routing_number, bank_routing_number),',
      $s$bank_routing_number = NULL,
    bank_routing_number_encrypted = CASE WHEN NULLIF(btrim(p_bank_routing_number), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_bank_routing_number)) ELSE bank_routing_number_encrypted END,$s$);
    v_new := replace(v_new, 'bank_account_number = COALESCE(p_bank_account_number, bank_account_number),',
      $s$bank_account_number = NULL,
    bank_account_number_encrypted = CASE WHEN NULLIF(btrim(p_bank_account_number), '') IS NOT NULL THEN private.encrypt_sensitive(btrim(p_bank_account_number)) ELSE bank_account_number_encrypted END,
    bank_account_last4 = CASE WHEN NULLIF(btrim(p_bank_account_number), '') IS NOT NULL THEN right(btrim(p_bank_account_number), 4) ELSE bank_account_last4 END,
    banking_info_updated_at = CASE WHEN NULLIF(btrim(p_bank_account_number), '') IS NOT NULL OR NULLIF(btrim(p_bank_routing_number), '') IS NOT NULL THEN v_current_time ELSE banking_info_updated_at END,$s$);
    -- The W-9 row must not hold a plaintext ITIN; the ITIN lives encrypted on the person.
    v_new := replace(v_new, 'COALESCE(p_tax_ein, p_itin), p_w9_signature', 'p_tax_ein, p_w9_signature');
    EXECUTE v_new;
    v_n := v_n + 1;
  END LOOP;
  IF v_n = 0 THEN RAISE EXCEPTION 'complete_personnel_onboarding not found'; END IF;

  -- Onboarding transfer: read the encrypted values in memory so SSN/ITIN/bank still move.
  -- Values written back as plaintext are encrypted by trg_encrypt_sensitive before storage.
  FOR r IN SELECT p.oid, p.proname
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('move_onboarding_to_personnel', 'preview_move_onboarding') LOOP
    v_def := pg_get_functiondef(r.oid);
    IF position('private.decrypt_sensitive' IN v_def) > 0 THEN CONTINUE; END IF;
    IF (length(v_def) - length(replace(v_def, 'sj:=to_jsonb(s);', ''))) / length('sj:=to_jsonb(s);') <> 1 THEN
      RAISE EXCEPTION '% no longer matches the expected text', r.proname;
    END IF;
    EXECUTE replace(v_def, 'sj:=to_jsonb(s);', v_inject);
  END LOOP;
END;
$patch$;