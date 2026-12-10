-- APPLIED 2026-12-10 as drizzle/migrations/0123_phase8_lock_personnel_sensitive_columns.sql (after publish 6437196f was confirmed to name its columns).
-- The applied version also covers anon on personnel_registrations, which held a table-wide read grant. Kept for reference and rollback.
--
-- Goal: signed-in staff sessions can no longer download SSN, ITIN or bank numbers (readable or encrypted)
-- straight from the personnel / personnel_registrations tables. Full values stay available only through the
-- logged, role-checked functions (get_personnel_tax_identity, admin_get_personnel_banking, get_registration_ssn).
--
-- Why it must wait for publish: `authenticated` holds table-wide SELECT on both tables, and a column-level
-- REVOKE has no effect while a table-wide grant exists. The table-wide grant has to be replaced by a
-- column list, and from that moment any `select *` on these tables fails with "permission denied".
-- The published app must therefore already run the build where every read names its columns
-- (src/lib/personnelColumns.ts; guard test src/lib/personnelColumns.test.js).
--
-- Pre-flight (read-only) — both must return zero rows before applying:
--   SELECT id FROM public.personnel WHERE ssn_full IS NOT NULL OR itin IS NOT NULL
--      OR bank_routing_number IS NOT NULL OR bank_account_number IS NOT NULL;
--   SELECT id FROM public.personnel_registrations WHERE ssn_full IS NOT NULL;
--
-- Not affected: service_role (server functions), the SECURITY DEFINER read functions, INSERT/UPDATE/DELETE
-- grants (writes of readable values are still encrypted and cleared by trg_encrypt_sensitive).

-- 1. personnel: replace the table-wide read grant with every column except the eight sensitive ones.
REVOKE SELECT ON public.personnel FROM authenticated;
DO $do$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'personnel'
     AND column_name NOT IN ('ssn_full', 'itin', 'bank_routing_number', 'bank_account_number',
                             'ssn_encrypted', 'itin_encrypted', 'bank_routing_number_encrypted', 'bank_account_number_encrypted');
  EXECUTE format('GRANT SELECT (%s) ON public.personnel TO authenticated', cols);
END $do$;

-- 2. personnel_registrations: same treatment.
REVOKE SELECT ON public.personnel_registrations FROM authenticated;
DO $do$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'personnel_registrations'
     AND column_name NOT IN ('ssn_full', 'ssn_encrypted');
  EXECUTE format('GRANT SELECT (%s) ON public.personnel_registrations TO authenticated', cols);
END $do$;

-- 3. Belt and braces for anon (already column-scoped): make sure none of the sensitive columns is readable.
REVOKE SELECT (ssn_full, itin, bank_routing_number, bank_account_number,
               ssn_encrypted, itin_encrypted, bank_routing_number_encrypted, bank_account_number_encrypted)
  ON public.personnel FROM anon;
REVOKE SELECT (ssn_full, ssn_encrypted) ON public.personnel_registrations FROM anon;

-- After applying:
--   * Every NEW column added to these tables later needs its own
--       GRANT SELECT (new_column) ON public.personnel TO authenticated;
--     (column-level grants do not extend to future columns), and must be added to src/lib/personnelColumns.ts.
--   * Views or functions that run as the caller and read `personnel.*` need the same explicit columns.
--   * Verify as a signed-in manager: the personnel list loads, and
--       select ssn_encrypted from personnel limit 1   → permission denied.
--
-- Rollback:
--   GRANT SELECT ON public.personnel TO authenticated;
--   GRANT SELECT ON public.personnel_registrations TO authenticated;
