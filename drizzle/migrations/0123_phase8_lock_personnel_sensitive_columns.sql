-- Phase 8: column-level lockdown of SSN / ITIN / bank numbers (readable and encrypted).
-- Applied from docs/proposals/revoke_personnel_sensitive_columns.sql after the published build was confirmed
-- to name its columns on every personnel / personnel_registrations read.
-- Rollback:
--   GRANT SELECT ON public.personnel TO authenticated;
--   GRANT SELECT ON public.personnel_registrations TO authenticated, anon;

-- Pre-flight: no readable value may remain at rest.
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM public.personnel WHERE ssn_full IS NOT NULL OR itin IS NOT NULL
                OR bank_routing_number IS NOT NULL OR bank_account_number IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.personnel_registrations WHERE ssn_full IS NOT NULL) THEN
    RAISE EXCEPTION 'plaintext sensitive values still present; aborting lockdown';
  END IF;
END $do$;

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

-- 2. personnel_registrations: same treatment, for signed-in sessions and for anon
--    (anon also held a table-wide read grant here; row access was and stays blocked by RLS).
REVOKE SELECT ON public.personnel_registrations FROM authenticated, anon;
DO $do$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'personnel_registrations'
     AND column_name NOT IN ('ssn_full', 'ssn_encrypted');
  EXECUTE format('GRANT SELECT (%s) ON public.personnel_registrations TO authenticated, anon', cols);
END $do$;

-- 3. Belt and braces: none of the sensitive columns is readable by anon or authenticated.
REVOKE SELECT (ssn_full, itin, bank_routing_number, bank_account_number,
               ssn_encrypted, itin_encrypted, bank_routing_number_encrypted, bank_account_number_encrypted)
  ON public.personnel FROM anon, authenticated;
REVOKE SELECT (ssn_full, ssn_encrypted) ON public.personnel_registrations FROM anon, authenticated;