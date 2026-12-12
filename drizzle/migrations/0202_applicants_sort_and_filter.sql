-- Owner request (Dec 12 2026): server-side sort and filters for the applicants lists (phone and desktop).
-- One row per application that passes the scope (search, project, site, posting, experience) and the filters, with what sorting needs.
-- p_fold = the desktop rule (archived people hidden; an approved person does not also wait in New / Needs info); the phone list passes false.
CREATE OR REPLACE FUNCTION public.applications_list_rows(
  p_search text DEFAULT ''::text, p_project uuid DEFAULT NULL::uuid, p_posting uuid DEFAULT NULL::uuid, p_experience text DEFAULT NULL::text,
  p_location uuid DEFAULT NULL::uuid, p_filters jsonb DEFAULT '{}'::jsonb, p_fold boolean DEFAULT true)
 RETURNS TABLE(id uuid, tab text, submitted_at timestamptz, created_at timestamptz, first_name text, last_name text, city text, state text, miles double precision)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH f AS (SELECT CASE WHEN jsonb_typeof(p_filters) = 'object' THEN p_filters ELSE '{}'::jsonb END AS j),
  site AS (SELECT l.lat, l.lng FROM public.project_locations l WHERE l.id = p_location AND l.lat IS NOT NULL AND l.lng IS NOT NULL)
  SELECT a.id,
         CASE WHEN a.status = 'approved' THEN 'approved'
              WHEN a.status = 'needs_info' THEN 'needs_info'
              WHEN a.status IN ('submitted', 'reviewing', 'updated') THEN 'new'
              ELSE 'not_selected' END,
         a.submitted_at, a.created_at, p.first_name, p.last_name, p.city, upper(btrim(p.state)),
         -- Straight-line miles from the home ZIP's center to the selected site (null when either point is unknown).
         (SELECT 3958.8 * 2 * asin(sqrt(least(1::double precision,
                   power(sin(radians(h.lat - s.lat) / 2), 2) + cos(radians(s.lat)) * cos(radians(h.lat)) * power(sin(radians(h.lng - s.lng) / 2), 2))))
            FROM site s
            CROSS JOIN LATERAL (SELECT COALESCE(p.home_lat, (SELECT z.lat FROM public.zip_centroids z WHERE z.zip = left(btrim(p.home_zip), 5))) AS lat,
                                       COALESCE(p.home_lng, (SELECT z.lng FROM public.zip_centroids z WHERE z.zip = left(btrim(p.home_zip), 5))) AS lng) h
           WHERE h.lat IS NOT NULL AND h.lng IS NOT NULL)
    FROM public.applications a
    JOIN public.applicants p ON p.id = a.applicant_id
    CROSS JOIN f
    LEFT JOIN LATERAL (SELECT w.id, w.onboarding_status, w.onboarding_completed_at, w.shirt_size, w.boot_size
                         FROM public.personnel w WHERE w.applicant_id = a.applicant_id AND w.deleted_at IS NULL AND w.merged_into_id IS NULL
                        ORDER BY w.created_at DESC LIMIT 1) pe ON true
   WHERE (NOT p_fold OR p.status <> 'archived')
     AND (p_posting IS NULL OR a.job_posting_id = p_posting)
     AND ((p_project IS NULL AND p_location IS NULL) OR EXISTS (
            SELECT 1 FROM public.job_postings jp
              JOIN public.project_task_orders o ON o.id = jp.task_order_id
             WHERE jp.id = a.job_posting_id
               AND (p_project IS NULL OR o.project_id = p_project)
               AND (p_location IS NULL OR o.location_id = p_location)))
     AND (NOT p_fold OR a.status NOT IN ('submitted', 'reviewing', 'updated', 'needs_info') OR NOT EXISTS (
            SELECT 1 FROM public.applications x WHERE x.applicant_id = a.applicant_id AND x.status = 'approved'))
     AND (p_experience IS NULL OR EXISTS (
            SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(a.answers) = 'object' THEN a.answers ELSE '{}'::jsonb END) e
             WHERE jsonb_typeof(e.value) = 'array' AND e.value ? p_experience))
     AND NOT EXISTS (
            SELECT 1
              FROM unnest((regexp_split_to_array(btrim(regexp_replace(coalesce(p_search, ''), '[%_,()*"\\]', '', 'g')), '\s+'))[1:3]) w
             WHERE w <> '' AND NOT (
               CASE WHEN w ~ '^[0-9+.\-]+$' AND length(regexp_replace(w, '\D', '', 'g')) >= 3
                 THEN regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') LIKE '%' || right(regexp_replace(w, '\D', '', 'g'), 10) || '%'
                 ELSE (p.first_name ILIKE '%' || w || '%' OR p.last_name ILIKE '%' || w || '%'
                       OR p.email ILIKE '%' || w || '%' OR p.phone ILIKE '%' || w || '%')
               END))
     -- Filters. Choices inside one filter are "any of"; different filters must all hold.
     AND (jsonb_typeof(f.j->'sex') IS DISTINCT FROM 'array' OR jsonb_array_length(f.j->'sex') = 0
          OR f.j->'sex' ? (CASE WHEN p.gender IN ('male', 'female') THEN p.gender ELSE 'none' END))
     AND (f.j->>'photo' IS NULL OR (f.j->>'photo' = 'yes') = (NULLIF(btrim(p.photo_url), '') IS NOT NULL))
     AND (f.j->>'returning' IS NULL OR (f.j->>'returning' = 'yes') = EXISTS (
            SELECT 1 FROM public.applications x WHERE x.applicant_id = a.applicant_id AND x.id <> a.id
               AND COALESCE(x.submitted_at, x.created_at) < COALESCE(a.submitted_at, a.created_at)))
     AND (f.j->>'sizes' IS NULL OR (f.j->>'sizes' = 'yes') = (
            COALESCE(NULLIF(btrim(p.shirt_size), ''), NULLIF(btrim(pe.shirt_size), '')) IS NOT NULL
            AND COALESCE(NULLIF(btrim(p.boot_size), ''), NULLIF(btrim(pe.boot_size), '')) IS NOT NULL))
     AND (jsonb_typeof(f.j->'states') IS DISTINCT FROM 'array' OR jsonb_array_length(f.j->'states') = 0
          OR f.j->'states' ? COALESCE(upper(btrim(p.state)), ''))
     AND (f.j->>'applied_from' IS NULL OR COALESCE(a.submitted_at, a.created_at) >= (f.j->>'applied_from')::timestamptz)
     AND (f.j->>'applied_to' IS NULL OR COALESCE(a.submitted_at, a.created_at) < (f.j->>'applied_to')::timestamptz)
     AND (jsonb_typeof(f.j->'lang') IS DISTINCT FROM 'array' OR jsonb_array_length(f.j->'lang') = 0
          OR f.j->'lang' ? COALESCE(lower(p.consent_language), ''))
     AND (jsonb_typeof(f.j->'onboarding') IS DISTINCT FROM 'array' OR jsonb_array_length(f.j->'onboarding') = 0
          OR f.j->'onboarding' ? (CASE
               WHEN pe.id IS NULL THEN 'not_started'
               WHEN pe.onboarding_completed_at IS NOT NULL OR pe.onboarding_status = 'completed' THEN 'done'
               WHEN pe.onboarding_status = 'in_progress' OR EXISTS (
                      SELECT 1 FROM public.personnel_onboarding_tokens t WHERE t.personnel_id = pe.id AND (t.first_opened_at IS NOT NULL OR t.used_at IS NOT NULL)) THEN 'in_progress'
               ELSE 'not_started' END))
     AND (f.j->>'assigned' IS NULL OR (f.j->>'assigned' = 'yes') = (pe.id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.location_assignments la JOIN public.project_locations l ON l.id = la.location_id
             WHERE la.personnel_id = pe.id AND l.status NOT IN ('closed', 'complete')
               AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now()))))))
$function$;

-- The four tab totals for the same scope and filters, the postings that have applications, and the states to offer.
CREATE OR REPLACE FUNCTION public.applications_list_counts(
  p_search text DEFAULT ''::text, p_project uuid DEFAULT NULL::uuid, p_posting uuid DEFAULT NULL::uuid, p_experience text DEFAULT NULL::text,
  p_location uuid DEFAULT NULL::uuid, p_filters jsonb DEFAULT '{}'::jsonb, p_fold boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'new', count(*) FILTER (WHERE r.tab = 'new'),
    'needs_info', count(*) FILTER (WHERE r.tab = 'needs_info'),
    'approved', count(*) FILTER (WHERE r.tab = 'approved'),
    'not_selected', count(*) FILTER (WHERE r.tab = 'not_selected'),
    'postings', coalesce((
      SELECT jsonb_agg(DISTINCT a.job_posting_id) FROM public.applications a
       WHERE (p_project IS NULL AND p_location IS NULL) OR EXISTS (
            SELECT 1 FROM public.job_postings jp
              JOIN public.project_task_orders o ON o.id = jp.task_order_id
             WHERE jp.id = a.job_posting_id
               AND (p_project IS NULL OR o.project_id = p_project)
               AND (p_location IS NULL OR o.location_id = p_location))), '[]'::jsonb),
    'states', coalesce((
      SELECT jsonb_agg(s.state ORDER BY s.state) FROM (
        SELECT DISTINCT r2.state FROM public.applications_list_rows(p_search, p_project, p_posting, p_experience, p_location,
                 (CASE WHEN jsonb_typeof(p_filters) = 'object' THEN p_filters ELSE '{}'::jsonb END) - 'states', p_fold) r2
         WHERE r2.state IS NOT NULL AND r2.state <> '') s), '[]'::jsonb))
    FROM public.applications_list_rows(p_search, p_project, p_posting, p_experience, p_location, p_filters, p_fold) r
$function$;

-- One page of one tab, in the chosen order: [{ id, miles }]. The browser then reads just those applications.
CREATE OR REPLACE FUNCTION public.applications_list_page(
  p_tab text, p_search text DEFAULT ''::text, p_project uuid DEFAULT NULL::uuid, p_posting uuid DEFAULT NULL::uuid, p_experience text DEFAULT NULL::text,
  p_location uuid DEFAULT NULL::uuid, p_filters jsonb DEFAULT '{}'::jsonb, p_fold boolean DEFAULT true,
  p_sort text DEFAULT 'newest'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'miles', round(q.miles::numeric)) ORDER BY q.rn), '[]'::jsonb)
    FROM (
      SELECT r.id, r.miles, row_number() OVER (ORDER BY
               CASE WHEN p_sort = 'closest' THEN r.miles END ASC NULLS LAST,
               CASE WHEN p_sort = 'oldest' THEN COALESCE(r.submitted_at, r.created_at) END ASC NULLS LAST,
               CASE p_sort WHEN 'name_az' THEN lower(btrim(coalesce(r.first_name, '') || ' ' || coalesce(r.last_name, '')))
                           WHEN 'last_az' THEN lower(btrim(coalesce(r.last_name, '') || ' ' || coalesce(r.first_name, '')))
                           WHEN 'city_az' THEN NULLIF(lower(btrim(r.city)), '') END ASC NULLS LAST,
               CASE WHEN p_sort = 'name_za' THEN lower(btrim(coalesce(r.first_name, '') || ' ' || coalesce(r.last_name, ''))) END DESC NULLS LAST,
               CASE WHEN p_sort = 'city_az' THEN lower(btrim(coalesce(r.first_name, '') || ' ' || coalesce(r.last_name, ''))) END ASC NULLS LAST,
               r.submitted_at DESC NULLS LAST, r.created_at DESC, r.id) AS rn
        FROM public.applications_list_rows(p_search, p_project, p_posting, p_experience, p_location, p_filters, p_fold) r
       WHERE r.tab = p_tab
       ORDER BY rn
       LIMIT least(greatest(coalesce(p_limit, 50), 1), 100) OFFSET greatest(coalesce(p_offset, 0), 0)) q
$function$;

REVOKE ALL ON FUNCTION public.applications_list_rows(text, uuid, uuid, text, uuid, jsonb, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.applications_list_counts(text, uuid, uuid, text, uuid, jsonb, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.applications_list_page(text, text, uuid, uuid, text, uuid, jsonb, boolean, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.applications_list_rows(text, uuid, uuid, text, uuid, jsonb, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.applications_list_counts(text, uuid, uuid, text, uuid, jsonb, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.applications_list_page(text, text, uuid, uuid, text, uuid, jsonb, boolean, text, integer, integer) TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS idx_applications_status_submitted ON public.applications (status, submitted_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_personnel_onboarding_tokens_personnel ON public.personnel_onboarding_tokens (personnel_id);