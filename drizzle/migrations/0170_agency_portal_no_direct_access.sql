CREATE FUNCTION public.is_agency_portal_user(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT _uid IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.agency_portal_users u WHERE u.user_id = _uid)
     AND NOT public.is_office_staff(_uid);
$fn$;
REVOKE ALL ON FUNCTION public.is_agency_portal_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_agency_portal_user(uuid) TO authenticated, service_role;
CREATE INDEX agency_portal_users_user_any ON public.agency_portal_users (user_id);

DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
       AND c.relname NOT IN ('user_roles', 'profiles', 'company_settings')
       AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname AND p.policyname = 'agency_portal_no_direct_access')
  LOOP
    EXECUTE format('CREATE POLICY agency_portal_no_direct_access ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))))', r.relname);
  END LOOP;
END $do$;