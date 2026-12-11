-- Phase 12 move: a pending site row on the job being left is ended too.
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
        AND (la.status = 'pending' OR (la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now())))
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

-- Join approval for someone with an ended (or pending) row at that site restores the row instead of failing on the one-row-per-person rule.
CREATE OR REPLACE FUNCTION public.approve_join_request(p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE r record; t record; v_person uuid; v_checkin uuid;
BEGIN
  IF NOT (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'manager'::app_role)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'forbidden');
  END IF;
  SELECT * INTO r FROM project_join_requests WHERE id = p_request AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_pending'); END IF;
  SELECT * INTO t FROM project_join_tokens WHERE id = r.token_id;

  v_person := r.matched_personnel_id;
  IF v_person IS NULL THEN
    SELECT id INTO v_person FROM personnel
    WHERE deleted_at IS NULL AND merged_into_id IS NULL
      AND regexp_replace(COALESCE(phone,''), '\D', '', 'g') IN (r.phone, '1' || r.phone)
    LIMIT 1;
  END IF;
  IF v_person IS NULL THEN
    INSERT INTO personnel (first_name, last_name, phone, email, status, non_billable, employer_customer_id, vendor_id, notes)
    VALUES (r.first_name, r.last_name, r.phone,
      COALESCE(r.email, lower(r.first_name) || '.' || regexp_replace(lower(r.last_name), '[^a-z]', '', 'g') || '.' || to_char(now(),'YYMMDDHH24MISS') || '@join-placeholder.invalid'),
      'active'::personnel_status, COALESCE(t.non_billable,false), t.employer_customer_id, t.vendor_id, 'Self-registered via project join link (approved)')
    RETURNING id INTO v_person;
  ELSE
    UPDATE personnel SET
      phone = COALESCE(NULLIF(phone,''), r.phone),
      email = CASE WHEN email LIKE '%placeholder.invalid' AND r.email IS NOT NULL THEN r.email ELSE email END
    WHERE id = v_person;
  END IF;

  IF r.location_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM location_assignments WHERE location_id = r.location_id AND personnel_id = v_person AND status='active') THEN
    INSERT INTO location_assignments (location_id, personnel_id, role_label, status, assigned_by)
    VALUES (r.location_id, v_person, t.role_label, 'active', auth.uid())
    ON CONFLICT (location_id, personnel_id) DO UPDATE SET status = 'active', unassigned_at = NULL, assigned_at = now(), assigned_by = EXCLUDED.assigned_by, role_label = coalesce(EXCLUDED.role_label, location_assignments.role_label);
  ELSIF r.location_id IS NULL AND NOT EXISTS (SELECT 1 FROM personnel_project_assignments WHERE personnel_id = v_person AND project_id = r.project_id AND status='active') THEN
    INSERT INTO personnel_project_assignments (personnel_id, project_id, work_classification, assigned_by)
    VALUES (v_person, r.project_id, t.role_label, auth.uid());
  END IF;

  IF r.location_id IS NOT NULL THEN
    SELECT id INTO v_checkin FROM site_checkin_tokens
    WHERE personnel_id = v_person AND location_id = r.location_id AND now() <= expires_at
    ORDER BY created_at DESC LIMIT 1;
    IF v_checkin IS NULL THEN
      INSERT INTO site_checkin_tokens (personnel_id, location_id, created_by) VALUES (v_person, r.location_id, auth.uid()) RETURNING id INTO v_checkin;
    END IF;
  END IF;

  UPDATE project_join_requests SET status='approved', decided_by=auth.uid(), decided_at=now(), matched_personnel_id=v_person WHERE id = p_request;
  RETURN jsonb_build_object('ok', true, 'personnel_id', v_person, 'punch_token', v_checkin, 'phone', r.phone, 'first_name', r.first_name);
END $fn$;

-- Already-approved people of one request onto its site, with the same rule as a fresh approval.
-- Skips anyone who is on that site already, was taken off it or off the project before, or is demobilized there. Sends nothing.
CREATE OR REPLACE FUNCTION public._request_roster_backfill(p_request uuid, p_by uuid, p_dry boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_project uuid; v_loc uuid; v_loc_status text; v_loc_name text; v_closed boolean; r record; v_res text;
  a_active text[] := '{}'; a_pending text[] := '{}'; s_already text[] := '{}'; s_removed text[] := '{}'; s_full text[] := '{}';
BEGIN
  SELECT t.project_id, t.location_id INTO v_project, v_loc FROM project_task_orders t WHERE t.id = p_request;
  IF v_loc IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_site'); END IF;
  SELECT status, name INTO v_loc_status, v_loc_name FROM project_locations WHERE id = v_loc;
  SELECT (deleted_at IS NOT NULL OR archived_at IS NOT NULL OR status::text = 'completed' OR stage::text IN ('complete','canceled')) INTO v_closed FROM projects WHERE id = v_project;
  IF coalesce(v_closed, true) OR v_loc_status IN ('closed','complete') THEN RETURN jsonb_build_object('ok', false, 'reason', 'closed'); END IF;
  FOR r IN
    SELECT DISTINCT ON (pe.id) pe.id AS pid, a.id AS app_id, trim(coalesce(pe.first_name,'')||' '||coalesce(pe.last_name,'')) AS name, tp.position_label AS role,
      (pe.onboarding_completed_at IS NOT NULL OR pe.onboarding_status = 'completed') AS onboarded
    FROM applications a JOIN job_postings jp ON jp.id = a.job_posting_id
    JOIN personnel pe ON pe.applicant_id = a.applicant_id AND pe.deleted_at IS NULL AND pe.merged_into_id IS NULL
    LEFT JOIN task_order_positions tp ON tp.id = a.position_id
    WHERE jp.task_order_id = p_request AND a.status::text = 'approved'
    ORDER BY pe.id, a.created_at DESC
  LOOP
    IF EXISTS (SELECT 1 FROM location_assignments la WHERE la.location_id = v_loc AND la.personnel_id = r.pid AND la.status IN ('active','pending')) THEN
      s_already := s_already || r.name; CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM location_assignments la WHERE la.location_id = v_loc AND la.personnel_id = r.pid)
       OR (EXISTS (SELECT 1 FROM personnel_project_assignments x WHERE x.personnel_id = r.pid AND x.project_id = v_project AND x.status <> 'active')
           AND NOT EXISTS (SELECT 1 FROM personnel_project_assignments x WHERE x.personnel_id = r.pid AND x.project_id = v_project AND x.status = 'active'))
       OR EXISTS (SELECT 1 FROM personnel_current_status cs WHERE cs.personnel_id = r.pid AND cs.project_id = v_project AND cs.status = 'demobilized') THEN
      s_removed := s_removed || r.name; CONTINUE;
    END IF;
    IF p_dry THEN
      IF r.onboarded THEN a_active := a_active || r.name; ELSE a_pending := a_pending || r.name; END IF;
      CONTINUE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM personnel_project_assignments WHERE personnel_id = r.pid AND project_id = v_project AND status = 'active') THEN
      INSERT INTO personnel_project_assignments (personnel_id, project_id, assigned_by, work_classification)
      VALUES (r.pid, v_project, p_by, r.role) ON CONFLICT (personnel_id, project_id) WHERE status = 'active' DO NOTHING;
    END IF;
    v_res := public._place_on_site(v_loc, r.pid, r.role, p_by, r.app_id, true);
    IF v_res = 'active' THEN a_active := a_active || r.name;
    ELSIF v_res = 'pending' THEN a_pending := a_pending || r.name;
    ELSIF v_res = 'full' THEN s_full := s_full || r.name;
    ELSE s_already := s_already || r.name; END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'location_id', v_loc, 'location_name', v_loc_name, 'added_active', to_jsonb(a_active), 'added_pending', to_jsonb(a_pending),
    'skipped_already', to_jsonb(s_already), 'skipped_removed', to_jsonb(s_removed), 'skipped_full', to_jsonb(s_full));
END $fn$;
REVOKE ALL ON FUNCTION public._request_roster_backfill(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_roster_backfill(p_request_id uuid, p_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v jsonb;
BEGIN
  IF NOT public._is_staff_manager() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  v := public._request_roster_backfill(p_request_id, auth.uid(), coalesce(p_dry_run, true));
  IF NOT coalesce(p_dry_run, true) AND (v->>'ok')::boolean THEN
    INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
    VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'request_roster_backfill', 'project_task_order', p_request_id, '{}'::jsonb, v, jsonb_build_object('at', now()), true);
  END IF;
  RETURN v;
END $fn$;
REVOKE ALL ON FUNCTION public.request_roster_backfill(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_roster_backfill(uuid, boolean) TO authenticated;