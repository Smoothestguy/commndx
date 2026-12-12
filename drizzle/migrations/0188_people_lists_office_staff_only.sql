CREATE OR REPLACE VIEW public.personnel_directory AS
 SELECT id, first_name, last_name, photo_url, status
   FROM public.personnel
  WHERE deleted_at IS NULL AND merged_into_id IS NULL
    AND (auth.uid() IS NULL OR public.is_office_staff(auth.uid()))
    AND NOT public.is_customer_ops(auth.uid())
    AND NOT public.is_agency_portal_user(auth.uid());

CREATE OR REPLACE VIEW public.personnel_current_status AS
 SELECT DISTINCT ON (l.personnel_id) l.personnel_id, pd.first_name, pd.last_name, l.status, l.project_id, p.name AS project_name, l.effective_at, l.note, l.set_by
   FROM public.personnel_status_log l
     LEFT JOIN public.personnel_directory pd ON pd.id = l.personnel_id
     LEFT JOIN public.projects p ON p.id = l.project_id
  WHERE (auth.uid() IS NULL OR public.is_office_staff(auth.uid()))
    AND NOT public.is_customer_ops(auth.uid())
    AND NOT public.is_agency_portal_user(auth.uid())
  ORDER BY l.personnel_id, l.effective_at DESC;