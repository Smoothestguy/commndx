-- Phase 15, part 1 (NOT APPLIED: waits on the migration-history repair). Apply with the database migration tool, as one migration.
-- ===== Item 2: other site in the same project counts as another job =====
DROP FUNCTION IF EXISTS public.approval_other_jobs(uuid[], jsonb);
CREATE FUNCTION public.approval_other_jobs(p_application_ids uuid[], p_links jsonb DEFAULT '{}'::jsonb, p_sites jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_out jsonb;
BEGIN
  IF NOT public._is_staff_manager() THEN RETURN '[]'::jsonb; END IF;
  WITH apps AS (
    SELECT a.id AS application_id, a.applicant_id, a.job_posting_id, t.project_id AS this_project_id,
           coalesce(t.location_id, (SELECT s.id FROM project_locations s
              WHERE s.id::text = (p_sites->>(a.id::text)) AND s.project_id = t.project_id)) AS this_location_id,
           coalesce(nullif(trim(t.title),''), pr.name, 'this job') AS this_job,
           trim(coalesce(ap.first_name,'')||' '||coalesce(ap.last_name,'')) AS full_name
    FROM applications a
    JOIN applicants ap ON ap.id = a.applicant_id
    LEFT JOIN job_postings jp ON jp.id = a.job_posting_id
    LEFT JOIN project_task_orders t ON t.id = jp.task_order_id
    LEFT JOIN projects pr ON pr.id = t.project_id
    WHERE a.id = ANY(p_application_ids)
  ), people AS (
    SELECT x.application_id, x.this_project_id, x.this_location_id, p.id AS personnel_id
    FROM apps x JOIN personnel p ON p.deleted_at IS NULL
      AND (p.applicant_id = x.applicant_id OR p.id::text = (p_links->>(x.application_id::text)))
  ), asg AS (
    SELECT pe.application_id, pe.personnel_id, ppa.project_id, ppa.assigned_at, NULL::uuid AS location_id, NULL::text AS location_name
    FROM people pe JOIN personnel_project_assignments ppa ON ppa.personnel_id = pe.personnel_id AND ppa.status='active' AND ppa.unassigned_at IS NULL
    WHERE ppa.project_id IS DISTINCT FROM pe.this_project_id
    UNION ALL
    SELECT pe.application_id, pe.personnel_id, pl.project_id, la.assigned_at, pl.id, pl.name
    FROM people pe JOIN location_assignments la ON la.personnel_id = pe.personnel_id AND la.status='active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())
    JOIN project_locations pl ON pl.id = la.location_id AND coalesce(pl.status,'active') NOT IN ('closed','complete')
    WHERE pl.project_id IS DISTINCT FROM pe.this_project_id
       -- A different site of the same project is a different job once the destination site is known.
       OR (pe.this_location_id IS NOT NULL AND pl.id <> pe.this_location_id)
  ), open_stays AS (
    SELECT DISTINCT pe.application_id, pe.personnel_id, pl.project_id, pl.id AS location_id, pl.name AS location_name
    FROM people pe JOIN visit_personnel vp ON vp.personnel_id = pe.personnel_id AND vp.checked_in_at IS NOT NULL AND vp.checked_out_at IS NULL AND vp.auto_closed_at IS NULL AND vp.checked_in_at > now() - interval '24 hours'
    JOIN location_visits lv ON lv.id = vp.visit_id JOIN project_locations pl ON pl.id = lv.location_id
  ), jobs AS (
    SELECT g.application_id, jsonb_agg(jsonb_build_object(
        'personnel_id', g.personnel_id, 'project_id', g.project_id, 'project_name', coalesce(pr.name,'Project'),
        'locations', g.locations, 'since', g.since,
        'same_project', (g.project_id IS NOT DISTINCT FROM x.this_project_id),
        'on_site_at', (SELECT o.location_name FROM open_stays o WHERE o.application_id=g.application_id AND o.personnel_id=g.personnel_id AND o.project_id=g.project_id
                         AND (g.project_id IS DISTINCT FROM x.this_project_id OR o.location_id IS DISTINCT FROM x.this_location_id) LIMIT 1)
      ) ORDER BY pr.name) AS jobs
    FROM (
      SELECT application_id, personnel_id, project_id, min(assigned_at) AS since,
             coalesce(jsonb_agg(DISTINCT location_name) FILTER (WHERE location_name IS NOT NULL), '[]'::jsonb) AS locations
      FROM asg GROUP BY 1,2,3
    ) g JOIN projects pr ON pr.id = g.project_id
    JOIN apps x ON x.application_id = g.application_id
    WHERE coalesce(pr.status::text,'') <> 'completed' AND coalesce(pr.stage::text,'') NOT IN ('complete','canceled')
    GROUP BY g.application_id
  ), also AS (
    SELECT x.application_id, jsonb_agg(DISTINCT coalesce(nullif(trim(t.title),''), pr.name, 'another posting')) AS titles
    FROM apps x JOIN applications o ON o.applicant_id = x.applicant_id AND o.id <> x.application_id AND o.status = 'approved' AND o.job_posting_id IS DISTINCT FROM x.job_posting_id
    JOIN job_postings jp ON jp.id = o.job_posting_id AND jp.is_open
    JOIN project_task_orders t ON t.id = jp.task_order_id
    LEFT JOIN projects pr ON pr.id = t.project_id
    WHERE t.project_id IS DISTINCT FROM x.this_project_id
      AND NOT EXISTS (SELECT 1 FROM asg s WHERE s.application_id = x.application_id AND s.project_id = t.project_id)
    GROUP BY x.application_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'application_id', x.application_id, 'name', x.full_name, 'this_job', x.this_job,
      'personnel_ids', coalesce((SELECT jsonb_agg(pe.personnel_id) FROM people pe WHERE pe.application_id = x.application_id), '[]'::jsonb),
      'jobs', coalesce(j.jobs, '[]'::jsonb), 'also_approved', coalesce(al.titles, '[]'::jsonb))), '[]'::jsonb)
  INTO v_out
  FROM apps x LEFT JOIN jobs j ON j.application_id = x.application_id LEFT JOIN also al ON al.application_id = x.application_id;
  RETURN v_out;
END $function$;
REVOKE ALL ON FUNCTION public.approval_other_jobs(uuid[], jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approval_other_jobs(uuid[], jsonb, jsonb) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.move_personnel_on_approval(uuid, jsonb);
CREATE FUNCTION public.move_personnel_on_approval(p_application_id uuid, p_moves jsonb, p_to_location uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  m jsonb; v_person uuid; v_project uuid; v_site text; v_to_job text; v_to_project uuid; v_applicant uuid; v_to_loc uuid; v_same boolean;
  v_loc_ids uuid[]; v_la_ids uuid[]; v_ppa_ids uuid[]; v_name text; v_moved int := 0;
  v_all_locs uuid[] := '{}'; v_all_projects uuid[] := '{}';
BEGIN
  IF NOT public._is_staff_manager() THEN RAISE EXCEPTION 'Ask a manager: only admins and managers can move people' USING ERRCODE = '42501'; END IF;
  SELECT a.applicant_id, t.project_id, coalesce(nullif(trim(t.title),''), pr.name, 'another job'),
         coalesce(t.location_id, (SELECT s.id FROM project_locations s WHERE s.id = p_to_location AND s.project_id = t.project_id))
    INTO v_applicant, v_to_project, v_to_job, v_to_loc
  FROM applications a LEFT JOIN job_postings jp ON jp.id = a.job_posting_id
  LEFT JOIN project_task_orders t ON t.id = jp.task_order_id LEFT JOIN projects pr ON pr.id = t.project_id
  WHERE a.id = p_application_id;
  IF v_applicant IS NULL THEN RAISE EXCEPTION 'Application not found'; END IF;

  FOR m IN SELECT * FROM jsonb_array_elements(coalesce(p_moves, '[]'::jsonb)) LOOP
    v_person := (m->>'personnel_id')::uuid; v_project := (m->>'project_id')::uuid;
    v_same := v_project IS NOT DISTINCT FROM v_to_project;
    -- Same project: only meaningful when the destination site is known (the person leaves the project's other sites, never the project).
    IF v_person IS NULL OR v_project IS NULL OR (v_same AND v_to_loc IS NULL) THEN CONTINUE; END IF;
    PERFORM 1 FROM personnel WHERE id = v_person FOR UPDATE;
    -- Never unassign someone who is clocked in on that job right now.
    SELECT pl.name INTO v_site FROM visit_personnel vp JOIN location_visits lv ON lv.id = vp.visit_id JOIN project_locations pl ON pl.id = lv.location_id
    WHERE vp.personnel_id = v_person AND pl.project_id = v_project AND (NOT v_same OR pl.id <> v_to_loc)
      AND vp.checked_in_at IS NOT NULL AND vp.checked_out_at IS NULL
      AND vp.auto_closed_at IS NULL AND vp.checked_in_at > now() - interval '24 hours' LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'On site now at % - unassign them after they clock out', v_site USING ERRCODE = 'P0001'; END IF;

    WITH u AS (
      UPDATE location_assignments la SET status = 'unassigned', unassigned_at = now()
      FROM project_locations pl
      WHERE pl.id = la.location_id AND pl.project_id = v_project AND la.personnel_id = v_person
        AND (NOT v_same OR pl.id <> v_to_loc)
        AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())))
      RETURNING la.id, la.location_id
    ) SELECT coalesce(array_agg(id), '{}'), coalesce(array_agg(DISTINCT location_id), '{}') INTO v_la_ids, v_loc_ids FROM u;

    v_ppa_ids := '{}';
    IF NOT v_same THEN
      WITH u AS (
        UPDATE personnel_project_assignments SET status = 'unassigned', unassigned_at = now(), unassigned_by = auth.uid(),
          unassigned_reason = 'other', unassigned_notes = 'Moved to ' || v_to_job || ' on approval'
        WHERE personnel_id = v_person AND project_id = v_project AND status = 'active' AND unassigned_at IS NULL
        RETURNING id
      ) SELECT coalesce(array_agg(id), '{}') INTO v_ppa_ids FROM u;
    END IF;

    IF cardinality(v_la_ids) = 0 AND cardinality(v_ppa_ids) = 0 THEN CONTINUE; END IF;
    SELECT trim(coalesce(first_name,'')||' '||coalesce(last_name,'')) INTO v_name FROM personnel WHERE id = v_person;
    INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
    VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'assignment_move_on_approval', 'personnel', v_person,
      jsonb_build_object('project_id', v_project, 'project_name', (SELECT name FROM projects WHERE id = v_project),
        'location_ids', to_jsonb(v_loc_ids), 'project_assignment_ids', to_jsonb(v_ppa_ids), 'location_assignment_ids', to_jsonb(v_la_ids)),
      jsonb_build_object('project_id', v_to_project, 'job', v_to_job, 'application_id', p_application_id, 'location_id', v_to_loc),
      jsonb_build_object('personnel_name', v_name, 'applicant_id', v_applicant, 'moved_at', now(), 'same_project', v_same), true);
    v_moved := v_moved + 1; v_all_locs := v_all_locs || v_loc_ids; v_all_projects := v_all_projects || v_project;
  END LOOP;
  RETURN jsonb_build_object('moved', v_moved, 'location_ids', to_jsonb(v_all_locs), 'project_ids', to_jsonb(v_all_projects));
END $function$;
REVOKE ALL ON FUNCTION public.move_personnel_on_approval(uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.move_personnel_on_approval(uuid, jsonb, uuid) TO authenticated, service_role;

-- ===== Item 17: people still active on closed / completed sites =====
CREATE FUNCTION public._closed_site_end(p_location uuid)
 RETURNS TABLE(end_date date, end_source text, tz text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT coalesce(pl.closeout_date, pl.demobe_date, (pl.closed_at AT TIME ZONE z.tz)::date, lw.d, (now() AT TIME ZONE z.tz)::date),
         CASE WHEN pl.closeout_date IS NOT NULL THEN 'closeout date' WHEN pl.demobe_date IS NOT NULL THEN 'demobilization date'
              WHEN pl.closed_at IS NOT NULL THEN 'date it was closed' WHEN lw.d IS NOT NULL THEN 'last day worked on site' ELSE 'today' END,
         z.tz
  FROM project_locations pl
  LEFT JOIN projects pr ON pr.id = pl.project_id
  CROSS JOIN LATERAL (SELECT coalesce(nullif(pl.timezone,''), nullif(pr.timezone,''), 'America/Chicago') AS tz) z
  LEFT JOIN LATERAL (
    SELECT max((coalesce(vp.checked_in_at, lv.check_in_at) AT TIME ZONE z.tz)::date) AS d
    FROM location_visits lv JOIN visit_personnel vp ON vp.visit_id = lv.id WHERE lv.location_id = pl.id
  ) lw ON true
  WHERE pl.id = p_location
$function$;
REVOKE ALL ON FUNCTION public._closed_site_end(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._closed_site_end(uuid) TO service_role;

CREATE FUNCTION public.closed_site_active_assignments()
 RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public._is_staff_manager() THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'assignment_id', la.id, 'personnel_id', la.personnel_id,
      'name', trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),
      'role_label', la.role_label, 'location_id', pl.id, 'location_name', pl.name, 'project_name', pr.name,
      'site_status', CASE WHEN pl.status IN ('closed','complete','completed') THEN pl.status ELSE 'project ended' END,
      'assigned_at', la.assigned_at, 'end_date', e.end_date, 'end_source', e.end_source,
      'on_site_now', EXISTS (SELECT 1 FROM visit_personnel vp JOIN location_visits lv ON lv.id = vp.visit_id
         WHERE lv.location_id = pl.id AND vp.personnel_id = la.personnel_id AND vp.checked_in_at IS NOT NULL AND vp.checked_out_at IS NULL
           AND vp.auto_closed_at IS NULL AND vp.checked_in_at > now() - interval '24 hours'))
      ORDER BY pl.name, p.last_name, p.first_name)
    FROM location_assignments la
    JOIN project_locations pl ON pl.id = la.location_id
    JOIN personnel p ON p.id = la.personnel_id
    LEFT JOIN projects pr ON pr.id = pl.project_id
    CROSS JOIN LATERAL public._closed_site_end(pl.id) e
    WHERE la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())
      AND (pl.status IN ('closed','complete','completed') OR pr.status::text = 'completed' OR pr.stage::text IN ('complete','canceled'))
  ), '[]'::jsonb);
END $function$;
REVOKE ALL ON FUNCTION public.closed_site_active_assignments() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.closed_site_active_assignments() TO authenticated, service_role;

CREATE FUNCTION public.end_closed_site_assignments(p_assignment_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; v_end timestamptz; v_ended int := 0; v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only an admin can end these assignments' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(p_assignment_ids), 0) = 0 OR cardinality(p_assignment_ids) > 500 THEN
    RAISE EXCEPTION 'Choose between 1 and 500 assignments';
  END IF;
  FOR r IN
    SELECT la.id, la.personnel_id, la.location_id, la.assigned_at, la.unassigned_at, la.role_label, pl.name AS location_name,
           trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')) AS full_name, e.end_date, e.end_source, e.tz
    FROM location_assignments la
    JOIN project_locations pl ON pl.id = la.location_id
    JOIN personnel p ON p.id = la.personnel_id
    LEFT JOIN projects pr ON pr.id = pl.project_id
    CROSS JOIN LATERAL public._closed_site_end(pl.id) e
    WHERE la.id = ANY(p_assignment_ids)
      AND la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())
      AND (pl.status IN ('closed','complete','completed') OR pr.status::text = 'completed' OR pr.stage::text IN ('complete','canceled'))
    FOR UPDATE OF la
  LOOP
    IF EXISTS (SELECT 1 FROM visit_personnel vp JOIN location_visits lv ON lv.id = vp.visit_id
        WHERE lv.location_id = r.location_id AND vp.personnel_id = r.personnel_id AND vp.checked_in_at IS NOT NULL AND vp.checked_out_at IS NULL
          AND vp.auto_closed_at IS NULL AND vp.checked_in_at > now() - interval '24 hours') THEN
      v_skipped := v_skipped || jsonb_build_object('assignment_id', r.id, 'name', r.full_name, 'reason', 'clocked in now');
      CONTINUE;
    END IF;
    -- Next local midnight after the last day, never before the day they were assigned.
    v_end := greatest(((r.end_date + 1)::timestamp AT TIME ZONE r.tz), r.assigned_at);
    UPDATE location_assignments SET status = 'unassigned', unassigned_at = v_end WHERE id = r.id;
    INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
    VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'assignment_end_closed_site', 'personnel', r.personnel_id,
      jsonb_build_object('location_assignment_id', r.id, 'status', 'active', 'unassigned_at', r.unassigned_at),
      jsonb_build_object('location_assignment_id', r.id, 'status', 'unassigned', 'unassigned_at', v_end),
      jsonb_build_object('personnel_name', r.full_name, 'location_id', r.location_id, 'location_name', r.location_name,
        'role_label', r.role_label, 'end_date', r.end_date, 'end_source', r.end_source), true);
    v_ended := v_ended + 1;
  END LOOP;
  RETURN jsonb_build_object('ended', v_ended, 'skipped', v_skipped);
END $function$;
REVOKE ALL ON FUNCTION public.end_closed_site_assignments(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_closed_site_assignments(uuid[]) TO authenticated, service_role;

-- ===== Item 18: email opt-out =====
ALTER TABLE public.applicants ADD COLUMN IF NOT EXISTS email_opted_out_at timestamptz;
ALTER TABLE public.personnel ADD COLUMN IF NOT EXISTS email_opted_out_at timestamptz;
GRANT SELECT (email_opted_out_at) ON public.personnel TO authenticated;

CREATE FUNCTION public.email_opted_out(p_email text)
 RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT nullif(btrim(coalesce(p_email,'')), '') IS NOT NULL AND (
    EXISTS (SELECT 1 FROM applicants WHERE lower(btrim(email)) = lower(btrim(p_email)) AND email_opted_out_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM personnel WHERE lower(btrim(email)) = lower(btrim(p_email)) AND email_opted_out_at IS NOT NULL AND deleted_at IS NULL))
$function$;
REVOKE ALL ON FUNCTION public.email_opted_out(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_opted_out(text) TO service_role;

CREATE FUNCTION public.set_email_opt_out(p_email text, p_out boolean)
 RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_email text := lower(btrim(coalesce(p_email, ''))); a int; b int;
BEGIN
  IF v_email = '' OR v_email LIKE '%@no-email.%' THEN RETURN 0; END IF;
  UPDATE applicants SET email_opted_out_at = CASE WHEN p_out THEN coalesce(email_opted_out_at, now()) END
   WHERE lower(btrim(email)) = v_email AND (email_opted_out_at IS NULL) = p_out;
  GET DIAGNOSTICS a = ROW_COUNT;
  UPDATE personnel SET email_opted_out_at = CASE WHEN p_out THEN coalesce(email_opted_out_at, now()) END
   WHERE lower(btrim(email)) = v_email AND deleted_at IS NULL AND (email_opted_out_at IS NULL) = p_out;
  GET DIAGNOSTICS b = ROW_COUNT;
  RETURN a + b;
END $function$;
REVOKE ALL ON FUNCTION public.set_email_opt_out(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_email_opt_out(text, boolean) TO service_role;
