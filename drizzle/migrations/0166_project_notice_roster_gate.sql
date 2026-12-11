-- Agency and customer personnel get project notices only while they are active or pending on that project's or
-- site's roster, and nothing after they are unassigned from the project. One rule for every sender.
CREATE FUNCTION public._project_notice_blocked(p_personnel_ids uuid[], p_project_id uuid, p_location_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  WITH ctx AS (
    SELECT COALESCE(p_project_id, (SELECT l.project_id FROM public.project_locations l WHERE l.id = p_location_id)) AS project_id
  ),
  who AS (
    SELECT p.id FROM public.personnel p
     WHERE p.id = ANY (COALESCE(p_personnel_ids, '{}'::uuid[])) AND public.personnel_kind(p.id) IN ('agency', 'customer')
  )
  SELECT COALESCE(array_agg(w.id), '{}'::uuid[])
    FROM who w CROSS JOIN ctx
   WHERE
     -- Unassigned from the project (latest status), when a project is known.
     (ctx.project_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM (SELECT s.status, s.project_id FROM public.personnel_status_log s WHERE s.personnel_id = w.id ORDER BY s.effective_at DESC LIMIT 1) latest
         WHERE latest.status = 'demobilized' AND (latest.project_id IS NULL OR latest.project_id = ctx.project_id)))
     OR NOT (
       CASE
         -- A site message: on that site's roster, pending or active.
         WHEN p_location_id IS NOT NULL THEN EXISTS (
           SELECT 1 FROM public.location_assignments la
            WHERE la.personnel_id = w.id AND la.location_id = p_location_id
              AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now()))))
         -- A project message: on the project roster, or on one of its site rosters.
         WHEN ctx.project_id IS NOT NULL THEN EXISTS (
             SELECT 1 FROM public.personnel_project_assignments pa
              WHERE pa.personnel_id = w.id AND pa.project_id = ctx.project_id AND pa.status = 'active')
           OR EXISTS (
             SELECT 1 FROM public.location_assignments la JOIN public.project_locations l ON l.id = la.location_id
              WHERE la.personnel_id = w.id AND l.project_id = ctx.project_id
                AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now()))))
         -- No project named (a direct message): on any roster right now.
         ELSE EXISTS (
             SELECT 1 FROM public.personnel_project_assignments pa WHERE pa.personnel_id = w.id AND pa.status = 'active')
           OR EXISTS (
             SELECT 1 FROM public.location_assignments la
              WHERE la.personnel_id = w.id
                AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now()))))
       END);
$fn$;
REVOKE ALL ON FUNCTION public._project_notice_blocked(uuid[], uuid, uuid) FROM PUBLIC, anon, authenticated;

-- What senders call. Anyone who is not the server or office staff gets "everyone blocked" (fails closed, reveals nothing).
CREATE FUNCTION public.project_notice_blocked(p_personnel_ids uuid[], p_project_id uuid DEFAULT NULL, p_location_id uuid DEFAULT NULL)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE
    WHEN COALESCE(auth.role(), '') = 'service_role' OR COALESCE(public.is_office_staff(auth.uid()), false)
      THEN public._project_notice_blocked(p_personnel_ids, p_project_id, p_location_id)
    ELSE COALESCE(p_personnel_ids, '{}'::uuid[]) END;
$fn$;
REVOKE ALL ON FUNCTION public.project_notice_blocked(uuid[], uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_notice_blocked(uuid[], uuid, uuid) TO authenticated, service_role;

-- In-app notices follow the same rule, whoever creates them.
CREATE FUNCTION public.guard_personnel_notice_roster() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_loc uuid; v_proj uuid;
BEGIN
  IF public.personnel_kind(NEW.personnel_id) NOT IN ('agency', 'customer') THEN RETURN NEW; END IF;
  IF (NEW.metadata->>'location_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v_loc := (NEW.metadata->>'location_id')::uuid; END IF;
  IF (NEW.metadata->>'project_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v_proj := (NEW.metadata->>'project_id')::uuid; END IF;
  IF NEW.personnel_id = ANY (public._project_notice_blocked(ARRAY[NEW.personnel_id], v_proj, v_loc)) THEN
    RAISE EXCEPTION 'Agency and customer personnel only get notices while they are on that roster. Nothing was sent.' USING ERRCODE = 'PN001';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_personnel_notice_roster() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_guard_personnel_notice_roster BEFORE INSERT ON public.personnel_notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_personnel_notice_roster();