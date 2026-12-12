-- 1) Staff directory views: nothing for agency portal logins (same rule as customer ops), and read-only.
CREATE OR REPLACE VIEW public.personnel_directory AS
 SELECT id, first_name, last_name, photo_url, status
   FROM public.personnel
  WHERE deleted_at IS NULL AND merged_into_id IS NULL
    AND NOT public.is_customer_ops(auth.uid())
    AND NOT public.is_agency_portal_user(auth.uid());

CREATE OR REPLACE VIEW public.personnel_current_status AS
 SELECT DISTINCT ON (l.personnel_id) l.personnel_id, pd.first_name, pd.last_name, l.status, l.project_id, p.name AS project_name, l.effective_at, l.note, l.set_by
   FROM public.personnel_status_log l
     LEFT JOIN public.personnel_directory pd ON pd.id = l.personnel_id
     LEFT JOIN public.projects p ON p.id = l.project_id
  WHERE NOT public.is_customer_ops(auth.uid())
    AND NOT public.is_agency_portal_user(auth.uid())
  ORDER BY l.personnel_id, l.effective_at DESC;

REVOKE ALL ON public.personnel_directory, public.personnel_current_status FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.personnel_directory, public.personnel_current_status TO authenticated;

-- 2) Company settings (tax id, rates, footers): office staff only.
DROP POLICY IF EXISTS "Signed-in accounts can view company settings" ON public.company_settings;
CREATE POLICY "Office staff can view company settings" ON public.company_settings FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))));
DROP POLICY IF EXISTS agency_portal_no_direct_access ON public.company_settings;
CREATE POLICY agency_portal_no_direct_access ON public.company_settings AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

-- What a worker portal login may know about the company: name, logo, phone and the overtime settings its hours use.
CREATE OR REPLACE FUNCTION public.company_basic_info()
 RETURNS TABLE(company_name text, logo_url text, phone text, overtime_threshold numeric, weekly_overtime_threshold numeric, overtime_multiplier numeric, holiday_multiplier numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT c.company_name::text, c.logo_url::text, c.phone::text, c.overtime_threshold::numeric, c.weekly_overtime_threshold::numeric, c.overtime_multiplier::numeric, c.holiday_multiplier::numeric
    FROM public.company_settings c
   WHERE auth.uid() IS NOT NULL
     AND NOT public.is_customer_ops(auth.uid())
     AND NOT public.is_agency_portal_user(auth.uid())
   ORDER BY c.created_at LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.company_basic_info() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_basic_info() TO authenticated, service_role;

-- 3) Applicant lookups by email or phone: server only (nothing in the app calls them).
REVOKE ALL ON FUNCTION public.find_applicant_id_by_email(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.find_applicant_id_by_contact(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_applicant_id_by_email(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.find_applicant_id_by_contact(text, text) TO service_role;