CREATE OR REPLACE FUNCTION public.approval_other_jobs(p_application_ids uuid[], p_links jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_out jsonb;
BEGIN
  IF NOT public._is_staff_manager() THEN RETURN '[]'::jsonb; END IF;
  WITH apps AS (
    SELECT a.id AS application_id, a.applicant_id, a.job_posting_id, t.project_id AS this_project_id,
           coalesce(nullif(trim(t.title),''), pr.name, 'this job') AS this_job,
           trim(coalesce(ap.first_name,'')||' '||coalesce(ap.last_name,'')) AS full_name
    FROM applications a
    JOIN applicants ap ON ap.id = a.applicant_id
    LEFT JOIN job_postings jp ON jp.id = a.job_posting_id
    LEFT JOIN project_task_orders t ON t.id = jp.task_order_id
    LEFT JOIN projects pr ON pr.id = t.project_id
    WHERE a.id = ANY(p_application_ids)
  ), people AS (
    SELECT x.application_id, x.this_project_id, p.id AS personnel_id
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
  ), open_stays AS (
    SELECT DISTINCT pe.application_id, pe.personnel_id, pl.project_id, pl.name AS location_name
    FROM people pe JOIN visit_personnel vp ON vp.personnel_id = pe.personnel_id AND vp.checked_in_at IS NOT NULL AND vp.checked_out_at IS NULL AND vp.auto_closed_at IS NULL AND vp.checked_in_at > now() - interval '24 hours'
    JOIN location_visits lv ON lv.id = vp.visit_id JOIN project_locations pl ON pl.id = lv.location_id
  ), jobs AS (
    SELECT g.application_id, jsonb_agg(jsonb_build_object(
        'personnel_id', g.personnel_id, 'project_id', g.project_id, 'project_name', coalesce(pr.name,'Project'),
        'locations', g.locations, 'since', g.since,
        'on_site_at', (SELECT o.location_name FROM open_stays o WHERE o.application_id=g.application_id AND o.personnel_id=g.personnel_id AND o.project_id=g.project_id LIMIT 1)
      ) ORDER BY pr.name) AS jobs
    FROM (
      SELECT application_id, personnel_id, project_id, min(assigned_at) AS since,
             coalesce(jsonb_agg(DISTINCT location_name) FILTER (WHERE location_name IS NOT NULL), '[]'::jsonb) AS locations
      FROM asg GROUP BY 1,2,3
    ) g JOIN projects pr ON pr.id = g.project_id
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
END $fn$;

REVOKE ALL ON FUNCTION public.approval_other_jobs(uuid[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approval_other_jobs(uuid[], jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.move_personnel_on_approval(p_application_id uuid, p_moves jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  m jsonb; v_person uuid; v_project uuid; v_site text; v_to_job text; v_to_project uuid; v_applicant uuid;
  v_loc_ids uuid[]; v_la_ids uuid[]; v_ppa_ids uuid[]; v_name text; v_moved int := 0;
  v_all_locs uuid[] := '{}'; v_all_projects uuid[] := '{}';
BEGIN
  IF NOT public._is_staff_manager() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  SELECT a.applicant_id, t.project_id, coalesce(nullif(trim(t.title),''), pr.name, 'another job')
    INTO v_applicant, v_to_project, v_to_job
  FROM applications a LEFT JOIN job_postings jp ON jp.id = a.job_posting_id
  LEFT JOIN project_task_orders t ON t.id = jp.task_order_id LEFT JOIN projects pr ON pr.id = t.project_id
  WHERE a.id = p_application_id;
  IF v_applicant IS NULL THEN RAISE EXCEPTION 'Application not found'; END IF;

  FOR m IN SELECT * FROM jsonb_array_elements(coalesce(p_moves, '[]'::jsonb)) LOOP
    v_person := (m->>'personnel_id')::uuid; v_project := (m->>'project_id')::uuid;
    IF v_person IS NULL OR v_project IS NULL OR v_project IS NOT DISTINCT FROM v_to_project THEN CONTINUE; END IF;
    PERFORM 1 FROM personnel WHERE id = v_person FOR UPDATE;
    -- Never unassign someone who is clocked in on that job right now.
    SELECT pl.name INTO v_site FROM visit_personnel vp JOIN location_visits lv ON lv.id = vp.visit_id JOIN project_locations pl ON pl.id = lv.location_id
    WHERE vp.personnel_id = v_person AND pl.project_id = v_project AND vp.checked_in_at IS NOT NULL AND vp.checked_out_at IS NULL
      AND vp.auto_closed_at IS NULL AND vp.checked_in_at > now() - interval '24 hours' LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'On site now at % - unassign them after they clock out', v_site USING ERRCODE = 'P0001'; END IF;

    WITH u AS (
      UPDATE location_assignments la SET status = 'unassigned', unassigned_at = now()
      FROM project_locations pl
      WHERE pl.id = la.location_id AND pl.project_id = v_project AND la.personnel_id = v_person
        AND la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())
      RETURNING la.id, la.location_id
    ) SELECT coalesce(array_agg(id), '{}'), coalesce(array_agg(DISTINCT location_id), '{}') INTO v_la_ids, v_loc_ids FROM u;

    WITH u AS (
      UPDATE personnel_project_assignments SET status = 'unassigned', unassigned_at = now(), unassigned_by = auth.uid(),
        unassigned_reason = 'other', unassigned_notes = 'Moved to ' || v_to_job || ' on approval'
      WHERE personnel_id = v_person AND project_id = v_project AND status = 'active' AND unassigned_at IS NULL
      RETURNING id
    ) SELECT coalesce(array_agg(id), '{}') INTO v_ppa_ids FROM u;

    IF cardinality(v_la_ids) = 0 AND cardinality(v_ppa_ids) = 0 THEN CONTINUE; END IF;
    SELECT trim(coalesce(first_name,'')||' '||coalesce(last_name,'')) INTO v_name FROM personnel WHERE id = v_person;
    INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
    VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'assignment_move_on_approval', 'personnel', v_person,
      jsonb_build_object('project_id', v_project, 'project_name', (SELECT name FROM projects WHERE id = v_project),
        'location_ids', to_jsonb(v_loc_ids), 'project_assignment_ids', to_jsonb(v_ppa_ids), 'location_assignment_ids', to_jsonb(v_la_ids)),
      jsonb_build_object('project_id', v_to_project, 'job', v_to_job, 'application_id', p_application_id),
      jsonb_build_object('personnel_name', v_name, 'applicant_id', v_applicant, 'moved_at', now()), true);
    v_moved := v_moved + 1; v_all_locs := v_all_locs || v_loc_ids; v_all_projects := v_all_projects || v_project;
  END LOOP;
  RETURN jsonb_build_object('moved', v_moved, 'location_ids', to_jsonb(v_all_locs), 'project_ids', to_jsonb(v_all_projects));
END $fn$;

REVOKE ALL ON FUNCTION public.move_personnel_on_approval(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.move_personnel_on_approval(uuid, jsonb) TO authenticated;