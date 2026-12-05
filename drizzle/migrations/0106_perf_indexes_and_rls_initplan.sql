CREATE INDEX IF NOT EXISTS idx_personnel_status_created ON public.personnel (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_notifications_user_unread ON public.admin_notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_personnel_certifications_personnel ON public.personnel_certifications (personnel_id);
CREATE INDEX IF NOT EXISTS idx_personnel_languages_personnel ON public.personnel_languages (personnel_id);
CREATE INDEX IF NOT EXISTS idx_personnel_capabilities_personnel ON public.personnel_capabilities (personnel_id);
CREATE INDEX IF NOT EXISTS idx_time_entries_entry_date ON public.time_entries (entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_applications_applicant_created ON public.applications (applicant_id, created_at DESC);

DO $$
DECLARE r record; q text; c text; stmt text;
BEGIN
  FOR r IN SELECT * FROM pg_policies WHERE schemaname = 'public' AND tablename = ANY (ARRAY[
    'personnel','admin_notifications','applicants','applicant_capabilities','applications',
    'personnel_certifications','personnel_languages','personnel_capabilities','time_entries',
    'personnel_project_assignments','event_locations','event_companies','projects','project_locations'])
  LOOP
    q := r.qual; c := r.with_check;
    IF q IS NOT NULL THEN
      q := regexp_replace(q, '(?<!SELECT )\m(public\.)?(has_role|has_permission)\(auth\.uid\(\), ([^()]*)\)', '(SELECT \1\2((SELECT auth.uid()), \3))', 'g');
      q := regexp_replace(q, '(?<!SELECT )auth\.uid\(\)', '(SELECT auth.uid())', 'g');
    END IF;
    IF c IS NOT NULL THEN
      c := regexp_replace(c, '(?<!SELECT )\m(public\.)?(has_role|has_permission)\(auth\.uid\(\), ([^()]*)\)', '(SELECT \1\2((SELECT auth.uid()), \3))', 'g');
      c := regexp_replace(c, '(?<!SELECT )auth\.uid\(\)', '(SELECT auth.uid())', 'g');
    END IF;
    IF q IS DISTINCT FROM r.qual OR c IS DISTINCT FROM r.with_check THEN
      stmt := format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename);
      IF q IS NOT NULL THEN stmt := stmt || format(' USING (%s)', q); END IF;
      IF c IS NOT NULL THEN stmt := stmt || format(' WITH CHECK (%s)', c); END IF;
      EXECUTE stmt;
    END IF;
  END LOOP;
END $$;