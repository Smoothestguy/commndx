-- A roster entry no longer counts once the person's latest status is "unassigned from project" for that project,
-- including for direct messages that name no project.
CREATE OR REPLACE FUNCTION public._project_notice_blocked(p_personnel_ids uuid[], p_project_id uuid, p_location_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  WITH ctx AS (
    SELECT COALESCE(p_project_id, (SELECT l.project_id FROM public.project_locations l WHERE l.id = p_location_id)) AS project_id
  ),
  who AS (
    SELECT p.id,
           (SELECT s.status FROM public.personnel_status_log s WHERE s.personnel_id = p.id ORDER BY s.effective_at DESC LIMIT 1) AS last_status,
           (SELECT s.project_id FROM public.personnel_status_log s WHERE s.personnel_id = p.id ORDER BY s.effective_at DESC LIMIT 1) AS last_project
      FROM public.personnel p
     WHERE p.id = ANY (COALESCE(p_personnel_ids, '{}'::uuid[])) AND public.personnel_kind(p.id) IN ('agency', 'customer')
  ),
  -- Every roster the person is on right now (site rosters: pending or active; project rosters: active),
  -- leaving out projects they were unassigned from.
  rosters AS (
    SELECT w.id, l.project_id, la.location_id
      FROM who w
      JOIN public.location_assignments la ON la.personnel_id = w.id
      JOIN public.project_locations l ON l.id = la.location_id
     WHERE (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())))
       AND NOT (COALESCE(w.last_status, '') = 'demobilized' AND (w.last_project IS NULL OR w.last_project = l.project_id))
    UNION ALL
    SELECT w.id, pa.project_id, NULL::uuid
      FROM who w
      JOIN public.personnel_project_assignments pa ON pa.personnel_id = w.id
     WHERE pa.status = 'active'
       AND NOT (COALESCE(w.last_status, '') = 'demobilized' AND (w.last_project IS NULL OR w.last_project = pa.project_id))
  )
  SELECT COALESCE(array_agg(w.id), '{}'::uuid[])
    FROM who w CROSS JOIN ctx
   WHERE NOT EXISTS (
     SELECT 1 FROM rosters r
      WHERE r.id = w.id
        AND CASE
              WHEN p_location_id IS NOT NULL THEN r.location_id = p_location_id      -- a site message: that site's roster
              WHEN ctx.project_id IS NOT NULL THEN r.project_id = ctx.project_id     -- a project message: that project's rosters
              ELSE true                                                              -- no project named: any roster right now
            END);
$fn$;