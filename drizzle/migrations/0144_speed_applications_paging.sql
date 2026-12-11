CREATE OR REPLACE FUNCTION public.applications_tab_rows(
  p_tab text,
  p_search text DEFAULT '',
  p_project uuid DEFAULT NULL,
  p_posting uuid DEFAULT NULL,
  p_experience text DEFAULT NULL
) RETURNS SETOF public.applications
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT a.*
    FROM public.applications a
    JOIN public.applicants p ON p.id = a.applicant_id
   WHERE (CASE WHEN a.status = 'approved' THEN 'approved'
               WHEN a.status = 'needs_info' THEN 'needs_info'
               WHEN a.status IN ('submitted', 'reviewing', 'updated') THEN 'new'
               ELSE 'not_selected' END) = p_tab
     AND p.status <> 'archived'
     AND (p_posting IS NULL OR a.job_posting_id = p_posting)
     AND (p_project IS NULL OR EXISTS (
            SELECT 1 FROM public.job_postings jp
              JOIN public.project_task_orders o ON o.id = jp.task_order_id
             WHERE jp.id = a.job_posting_id AND o.project_id = p_project))
     -- An already-approved person does not also wait in New or Needs info.
     AND (a.status NOT IN ('submitted', 'reviewing', 'updated', 'needs_info') OR NOT EXISTS (
            SELECT 1 FROM public.applications x WHERE x.applicant_id = a.applicant_id AND x.status = 'approved'))
     AND (p_experience IS NULL OR EXISTS (
            SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(a.answers) = 'object' THEN a.answers ELSE '{}'::jsonb END) e
             WHERE jsonb_typeof(e.value) = 'array' AND e.value ? p_experience))
     -- Every typed word (at most three) must match the name, email or phone.
     AND NOT EXISTS (
            SELECT 1
              FROM unnest((regexp_split_to_array(btrim(regexp_replace(coalesce(p_search, ''), '[%_,()*"\\]', '', 'g')), '\s+'))[1:3]) w
             WHERE w <> '' AND NOT (
               CASE WHEN w ~ '^[0-9+.\-]+$' AND length(regexp_replace(w, '\D', '', 'g')) >= 3
                 THEN regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') LIKE '%' || right(regexp_replace(w, '\D', '', 'g'), 10) || '%'
                 ELSE (p.first_name ILIKE '%' || w || '%' OR p.last_name ILIKE '%' || w || '%'
                       OR p.email ILIKE '%' || w || '%' OR p.phone ILIKE '%' || w || '%')
               END))
$$;

CREATE OR REPLACE FUNCTION public.applications_tab_counts(
  p_search text DEFAULT '',
  p_project uuid DEFAULT NULL,
  p_posting uuid DEFAULT NULL,
  p_experience text DEFAULT NULL
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'new', (SELECT count(*) FROM public.applications_tab_rows('new', p_search, p_project, p_posting, p_experience)),
    'needs_info', (SELECT count(*) FROM public.applications_tab_rows('needs_info', p_search, p_project, p_posting, p_experience)),
    'approved', (SELECT count(*) FROM public.applications_tab_rows('approved', p_search, p_project, p_posting, p_experience)),
    'not_selected', (SELECT count(*) FROM public.applications_tab_rows('not_selected', p_search, p_project, p_posting, p_experience)),
    'postings', coalesce((
      SELECT jsonb_agg(DISTINCT a.job_posting_id) FROM public.applications a
       WHERE p_project IS NULL OR EXISTS (
            SELECT 1 FROM public.job_postings jp
              JOIN public.project_task_orders o ON o.id = jp.task_order_id
             WHERE jp.id = a.job_posting_id AND o.project_id = p_project)), '[]'::jsonb))
$$;

-- Approved applications that have other undecided applications from the same person, plus those applications ("also applied").
CREATE OR REPLACE FUNCTION public.applications_fold_scope()
RETURNS SETOF public.applications
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT a.*
    FROM public.applications a
   WHERE a.status IN ('approved', 'submitted', 'reviewing', 'updated', 'needs_info')
     AND a.applicant_id IN (
       SELECT u.applicant_id FROM public.applications u
        WHERE u.status IN ('submitted', 'reviewing', 'updated', 'needs_info')
          AND EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = u.applicant_id AND x.status = 'approved'))
$$;

REVOKE ALL ON FUNCTION public.applications_tab_rows(text, text, uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.applications_tab_counts(text, uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.applications_fold_scope() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.applications_tab_rows(text, text, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.applications_tab_counts(text, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.applications_fold_scope() TO authenticated;