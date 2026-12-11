
CREATE OR REPLACE FUNCTION public.application_card_extras(p_ids uuid[])
RETURNS TABLE(application_id uuid, personnel_id uuid, sites jsonb)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT a.id, pe.id,
    coalesce((SELECT jsonb_agg(jsonb_build_object('assignment_id', la.id, 'location_id', l.id, 'name', l.name, 'status', la.status, 'project_id', l.project_id)
                ORDER BY (la.status = 'active') DESC, la.created_at DESC)
       FROM location_assignments la JOIN project_locations l ON l.id = la.location_id
       WHERE la.personnel_id = pe.id AND l.status NOT IN ('closed','complete')
         AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())))), '[]'::jsonb)
  FROM applications a
  LEFT JOIN LATERAL (SELECT p.id FROM personnel p WHERE p.applicant_id = a.applicant_id AND p.deleted_at IS NULL AND p.merged_into_id IS NULL
                     ORDER BY p.created_at DESC LIMIT 1) pe ON true
  WHERE a.id = ANY(p_ids) AND cardinality(p_ids) <= 200;
$$;
REVOKE ALL ON FUNCTION public.application_card_extras(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.application_card_extras(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.application_site_options(p_application_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_status text; v_applicant uuid; v_project uuid; v_req_loc uuid; v_person uuid; v_onboarded boolean; v_project_name text; v_sites jsonb; v_current jsonb;
BEGIN
  IF NOT public._is_staff_manager() THEN RETURN jsonb_build_object('allowed', false); END IF;
  SELECT a.status::text, a.applicant_id, t.project_id, t.location_id INTO v_status, v_applicant, v_project, v_req_loc
  FROM applications a LEFT JOIN job_postings jp ON jp.id = a.job_posting_id LEFT JOIN project_task_orders t ON t.id = jp.task_order_id
  WHERE a.id = p_application_id;
  IF v_applicant IS NULL THEN RETURN jsonb_build_object('allowed', true, 'found', false); END IF;
  SELECT id, (onboarding_completed_at IS NOT NULL OR onboarding_status = 'completed') INTO v_person, v_onboarded
  FROM personnel WHERE applicant_id = v_applicant AND deleted_at IS NULL AND merged_into_id IS NULL ORDER BY created_at DESC LIMIT 1;
  SELECT name INTO v_project_name FROM projects WHERE id = v_project;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'project_id', s.project_id, 'project_name', s.project_name,
      'mobe_date', s.mobe_date, 'headcount', s.headcount, 'pending', s.pending, 'on', s.is_on,
      'group', CASE s.rank WHEN 0 THEN 'posting' WHEN 1 THEN 'project' ELSE 'other' END)
      ORDER BY s.rank, s.project_name, s.sort_order, s.name), '[]'::jsonb) INTO v_sites
  FROM (
    SELECT l.id, l.name, l.project_id, pr.name AS project_name, l.mobe_date, l.sort_order,
      (SELECT count(*) FROM location_assignments la WHERE la.location_id = l.id AND la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())) AS headcount,
      (SELECT count(*) FROM location_assignments la WHERE la.location_id = l.id AND la.status = 'pending') AS pending,
      CASE WHEN l.id = v_req_loc THEN 0 WHEN l.project_id = v_project THEN 1 ELSE 2 END AS rank,
      (v_person IS NOT NULL AND EXISTS (SELECT 1 FROM location_assignments la WHERE la.location_id = l.id AND la.personnel_id = v_person
         AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now()))))) AS is_on
    FROM project_locations l JOIN projects pr ON pr.id = l.project_id
    WHERE (l.status = 'active' OR (l.id = v_req_loc AND l.status NOT IN ('closed','complete')))
      AND pr.deleted_at IS NULL AND pr.archived_at IS NULL AND pr.status::text <> 'completed' AND pr.stage::text NOT IN ('complete','canceled')
  ) s;

  SELECT coalesce(jsonb_agg(jsonb_build_object('assignment_id', la.id, 'location_id', l.id, 'name', l.name, 'status', la.status)
            ORDER BY (la.status = 'active') DESC, la.created_at DESC), '[]'::jsonb) INTO v_current
  FROM location_assignments la JOIN project_locations l ON l.id = la.location_id
  WHERE la.personnel_id = v_person AND l.status NOT IN ('closed','complete')
    AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())));

  RETURN jsonb_build_object('allowed', true, 'found', true, 'approved', v_status = 'approved', 'personnel_id', v_person,
    'onboarded', coalesce(v_onboarded, false), 'project_id', v_project, 'project_name', v_project_name,
    'posting_location_id', v_req_loc, 'sites', v_sites, 'current', coalesce(v_current, '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.application_site_options(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.application_site_options(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.assign_application_to_site(p_application_id uuid, p_location_id uuid, p_confirm_other_project boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_status text; v_applicant uuid; v_post_project uuid; v_role text; v_person uuid;
  v_project uuid; v_project_name text; v_loc_name text; v_loc_status text; v_closed boolean; v_site text; v_added boolean := false; v_other boolean;
BEGIN
  IF NOT public._is_staff_manager() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  SELECT a.status::text, a.applicant_id, t.project_id, tp.position_label INTO v_status, v_applicant, v_post_project, v_role
  FROM applications a LEFT JOIN job_postings jp ON jp.id = a.job_posting_id
  LEFT JOIN project_task_orders t ON t.id = jp.task_order_id
  LEFT JOIN task_order_positions tp ON tp.id = a.position_id
  WHERE a.id = p_application_id;
  IF v_applicant IS NULL THEN RAISE EXCEPTION 'Application not found'; END IF;
  -- Assigning never approves anyone.
  IF v_status <> 'approved' THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_approved'); END IF;
  SELECT id INTO v_person FROM personnel WHERE applicant_id = v_applicant AND deleted_at IS NULL AND merged_into_id IS NULL ORDER BY created_at DESC LIMIT 1;
  IF v_person IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_worker'); END IF;

  SELECT project_id, name, status INTO v_project, v_loc_name, v_loc_status FROM project_locations WHERE id = p_location_id;
  IF v_project IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'missing'); END IF;
  IF v_loc_status IN ('closed','complete') THEN RETURN jsonb_build_object('ok', false, 'reason', 'site_closed', 'location_name', v_loc_name); END IF;
  SELECT name, (deleted_at IS NOT NULL OR archived_at IS NOT NULL OR status::text = 'completed' OR stage::text IN ('complete','canceled'))
    INTO v_project_name, v_closed FROM projects WHERE id = v_project;
  IF coalesce(v_closed, true) THEN RETURN jsonb_build_object('ok', false, 'reason', 'project_closed', 'project_name', v_project_name); END IF;
  v_other := v_post_project IS DISTINCT FROM v_project;
  IF v_other AND NOT coalesce(p_confirm_other_project, false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'other_project', 'project_name', v_project_name, 'location_name', v_loc_name);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM personnel_project_assignments WHERE personnel_id = v_person AND project_id = v_project AND status = 'active') THEN
    INSERT INTO personnel_project_assignments (personnel_id, project_id, assigned_by, work_classification)
    VALUES (v_person, v_project, auth.uid(), v_role) ON CONFLICT (personnel_id, project_id) WHERE status = 'active' DO NOTHING;
    v_added := true;
  END IF;

  -- The one site rule from approval: pending until onboarding is complete, active otherwise.
  v_site := public._place_on_site(p_location_id, v_person, v_role, auth.uid(), p_application_id, true);

  INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
  VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'approval_roster_placement', 'personnel', v_person, '{}'::jsonb,
    jsonb_build_object('project_id', v_project, 'project_added', v_added, 'location_id', p_location_id, 'site_status', v_site, 'role_label', v_role),
    jsonb_build_object('application_id', p_application_id, 'applicant_id', v_applicant, 'project_name', v_project_name, 'location_name', v_loc_name,
      'source', 'assign_to_site', 'other_project_confirmed', v_other), true);

  RETURN jsonb_build_object('ok', true, 'personnel_id', v_person, 'project_id', v_project, 'project_name', v_project_name, 'project_added', v_added,
    'location_id', p_location_id, 'location_name', v_loc_name, 'site_status', v_site, 'role_label', v_role);
END $$;
REVOKE ALL ON FUNCTION public.assign_application_to_site(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_application_to_site(uuid, uuid, boolean) TO authenticated;
