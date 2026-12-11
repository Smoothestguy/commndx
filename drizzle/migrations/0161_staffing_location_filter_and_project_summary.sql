DROP FUNCTION IF EXISTS public.applications_tab_counts(text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.applications_tab_rows(text, text, uuid, uuid, text);

CREATE FUNCTION public.applications_tab_rows(p_tab text, p_search text DEFAULT ''::text, p_project uuid DEFAULT NULL::uuid, p_posting uuid DEFAULT NULL::uuid, p_experience text DEFAULT NULL::text, p_location uuid DEFAULT NULL::uuid)
 RETURNS SETOF public.applications
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT a.*
    FROM public.applications a
    JOIN public.applicants p ON p.id = a.applicant_id
   WHERE (CASE WHEN a.status = 'approved' THEN 'approved'
               WHEN a.status = 'needs_info' THEN 'needs_info'
               WHEN a.status IN ('submitted', 'reviewing', 'updated') THEN 'new'
               ELSE 'not_selected' END) = p_tab
     AND p.status <> 'archived'
     AND (p_posting IS NULL OR a.job_posting_id = p_posting)
     AND ((p_project IS NULL AND p_location IS NULL) OR EXISTS (
            SELECT 1 FROM public.job_postings jp
              JOIN public.project_task_orders o ON o.id = jp.task_order_id
             WHERE jp.id = a.job_posting_id
               AND (p_project IS NULL OR o.project_id = p_project)
               AND (p_location IS NULL OR o.location_id = p_location)))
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
$function$;

CREATE FUNCTION public.applications_tab_counts(p_search text DEFAULT ''::text, p_project uuid DEFAULT NULL::uuid, p_posting uuid DEFAULT NULL::uuid, p_experience text DEFAULT NULL::text, p_location uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'new', (SELECT count(*) FROM public.applications_tab_rows('new', p_search, p_project, p_posting, p_experience, p_location)),
    'needs_info', (SELECT count(*) FROM public.applications_tab_rows('needs_info', p_search, p_project, p_posting, p_experience, p_location)),
    'approved', (SELECT count(*) FROM public.applications_tab_rows('approved', p_search, p_project, p_posting, p_experience, p_location)),
    'not_selected', (SELECT count(*) FROM public.applications_tab_rows('not_selected', p_search, p_project, p_posting, p_experience, p_location)),
    'postings', coalesce((
      SELECT jsonb_agg(DISTINCT a.job_posting_id) FROM public.applications a
       WHERE (p_project IS NULL AND p_location IS NULL) OR EXISTS (
            SELECT 1 FROM public.job_postings jp
              JOIN public.project_task_orders o ON o.id = jp.task_order_id
             WHERE jp.id = a.job_posting_id
               AND (p_project IS NULL OR o.project_id = p_project)
               AND (p_location IS NULL OR o.location_id = p_location))), '[]'::jsonb))
$function$;

-- Counts only (no names) for the project page's Staffing tab. Runs as the caller, so the existing access rules apply.
CREATE FUNCTION public.project_staffing_summary(p_project uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH posts AS (
    SELECT jp.id, jp.is_open, o.id AS request_id, coalesce(nullif(btrim(o.title), ''), 'Posting') AS title, o.location_id
      FROM public.job_postings jp JOIN public.project_task_orders o ON o.id = jp.task_order_id
     WHERE o.project_id = p_project),
  tabs AS (
    SELECT 'new' AS t, job_posting_id FROM public.applications_tab_rows('new', '', p_project)
    UNION ALL SELECT 'needs_info', job_posting_id FROM public.applications_tab_rows('needs_info', '', p_project)
    UNION ALL SELECT 'approved', job_posting_id FROM public.applications_tab_rows('approved', '', p_project)),
  placed AS (
    SELECT la.status, la.location_id, la.personnel_id, la.source_application_id, pe.applicant_id
      FROM public.location_assignments la
      JOIN public.project_locations l ON l.id = la.location_id
      JOIN public.personnel pe ON pe.id = la.personnel_id
     WHERE l.project_id = p_project AND la.status IN ('active', 'pending')),
  pend AS (
    SELECT a.job_posting_id, count(*) AS n
      FROM public.applications a JOIN public.applicants ap ON ap.id = a.applicant_id
     WHERE a.status = 'approved' AND ap.status <> 'archived' AND a.job_posting_id IN (SELECT id FROM posts)
       AND EXISTS (SELECT 1 FROM placed x WHERE x.status = 'pending' AND (x.source_application_id = a.id OR x.applicant_id = a.applicant_id))
       AND NOT EXISTS (SELECT 1 FROM placed x WHERE x.status = 'active' AND (x.source_application_id = a.id OR x.applicant_id = a.applicant_id))
     GROUP BY 1),
  roster AS (
    SELECT location_id, count(DISTINCT personnel_id) FILTER (WHERE status = 'active') AS active,
           count(DISTINCT personnel_id) FILTER (WHERE status = 'pending') AS pending
      FROM placed GROUP BY 1)
  SELECT jsonb_build_object(
    'postings', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'is_open', p.is_open, 'request_id', p.request_id, 'title', p.title, 'location_id', p.location_id,
        'new', (SELECT count(*) FROM tabs WHERE t = 'new' AND job_posting_id = p.id),
        'needs_info', (SELECT count(*) FROM tabs WHERE t = 'needs_info' AND job_posting_id = p.id),
        'approved', (SELECT count(*) FROM tabs WHERE t = 'approved' AND job_posting_id = p.id),
        'pending_onboarding', coalesce((SELECT n FROM pend WHERE job_posting_id = p.id), 0)) ORDER BY p.title, p.id) FROM posts p), '[]'::jsonb),
    'rosters', coalesce((SELECT jsonb_agg(jsonb_build_object('location_id', location_id, 'active', active, 'pending', pending)) FROM roster), '[]'::jsonb))
$function$;

REVOKE ALL ON FUNCTION public.applications_tab_rows(text, text, uuid, uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.applications_tab_counts(text, uuid, uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.project_staffing_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.applications_tab_rows(text, text, uuid, uuid, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.applications_tab_counts(text, uuid, uuid, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.project_staffing_summary(uuid) TO authenticated, service_role;