-- When each person last left this site's project (or this site's roster). Used only by the timesheet signature
-- sender: agency and customer personnel may still be asked to sign days they worked for 7 days after leaving.
CREATE OR REPLACE FUNCTION public.timesheet_signature_left_at(p_personnel_ids uuid[], p_location_id uuid)
RETURNS TABLE (personnel_id uuid, left_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  WITH ctx AS (SELECT l.project_id FROM public.project_locations l WHERE l.id = p_location_id)
  SELECT x.id, x.left_at FROM (
    SELECT p.id, GREATEST(
      (SELECT CASE WHEN s.status = 'demobilized' AND (s.project_id IS NULL OR s.project_id = ctx.project_id) AND s.effective_at <= now()
                   THEN s.effective_at END
         FROM public.personnel_status_log s WHERE s.personnel_id = p.id ORDER BY s.effective_at DESC LIMIT 1),
      (SELECT max(la.unassigned_at) FROM public.location_assignments la
        WHERE la.personnel_id = p.id AND la.location_id = p_location_id AND la.unassigned_at <= now()),
      (SELECT max(pa.unassigned_at) FROM public.personnel_project_assignments pa
        WHERE pa.personnel_id = p.id AND pa.project_id = ctx.project_id AND pa.unassigned_at <= now())
    ) AS left_at
    FROM public.personnel p CROSS JOIN ctx
    WHERE p.id = ANY (COALESCE(p_personnel_ids, '{}'::uuid[]))
  ) x WHERE x.left_at IS NOT NULL;
$fn$;
REVOKE ALL ON FUNCTION public.timesheet_signature_left_at(uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.timesheet_signature_left_at(uuid[], uuid) TO service_role;