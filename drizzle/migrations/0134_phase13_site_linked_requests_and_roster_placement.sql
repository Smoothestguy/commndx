-- Phase 13: staffing requests (recruiting "task orders") belong to a site; approval lands people on that site's roster.
ALTER TABLE public.project_task_orders ADD COLUMN IF NOT EXISTS location_id uuid NULL REFERENCES public.project_locations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_project_task_orders_location ON public.project_task_orders (location_id);
ALTER TABLE public.location_assignments ADD COLUMN IF NOT EXISTS source_application_id uuid NULL REFERENCES public.applications(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_location_assignments_source_application ON public.location_assignments (source_application_id) WHERE source_application_id IS NOT NULL;
GRANT SELECT (location_id), INSERT (location_id), UPDATE (location_id) ON public.project_task_orders TO authenticated;
GRANT SELECT (source_application_id), INSERT (source_application_id), UPDATE (source_application_id) ON public.location_assignments TO authenticated;
ALTER TABLE public.location_assignments ADD CONSTRAINT location_assignments_status_check CHECK (status IN ('active','unassigned','pending')) NOT VALID;
COMMENT ON COLUMN public.location_assignments.status IS 'active | unassigned | pending. pending = approved for this site, onboarding not finished: never counted as staffed, texted or punchable. A pending row always carries a closed window (unassigned_at in the past; 1970-01-01 for a first-time row) so date-window readers skip it; activation sets assigned_at = now() and clears unassigned_at.';

-- A request's site must belong to the request's project.
CREATE OR REPLACE FUNCTION public.guard_request_location() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.location_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.project_locations l WHERE l.id = NEW.location_id AND l.project_id = NEW.project_id) THEN
    RAISE EXCEPTION 'That site belongs to a different project' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_guard_request_location ON public.project_task_orders;
CREATE TRIGGER trg_guard_request_location BEFORE INSERT OR UPDATE OF location_id, project_id ON public.project_task_orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_request_location();

-- A site moved to another project leaves its requests behind (they become unlinked, never cross-project).
CREATE OR REPLACE FUNCTION public.unlink_requests_on_location_move() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  UPDATE public.project_task_orders SET location_id = NULL WHERE location_id = NEW.id AND project_id IS DISTINCT FROM NEW.project_id;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.unlink_requests_on_location_move() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_unlink_requests_on_location_move ON public.project_locations;
CREATE TRIGGER trg_unlink_requests_on_location_move AFTER UPDATE OF project_id ON public.project_locations
  FOR EACH ROW WHEN (OLD.project_id IS DISTINCT FROM NEW.project_id) EXECUTE FUNCTION public.unlink_requests_on_location_move();

-- One rule for putting a person on a site roster. Returns active | pending | already | full | closed | missing.
CREATE OR REPLACE FUNCTION public._place_on_site(p_location uuid, p_person uuid, p_role text, p_by uuid, p_application uuid, p_allow_pending boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_loc_status text; v_onboarded boolean; v_row public.location_assignments%ROWTYPE; v_target text; v_role text; v_has boolean;
BEGIN
  SELECT status INTO v_loc_status FROM project_locations WHERE id = p_location;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF v_loc_status IN ('closed','complete') THEN RETURN 'closed'; END IF;
  SELECT (onboarding_completed_at IS NOT NULL OR onboarding_status = 'completed') INTO v_onboarded FROM personnel WHERE id = p_person AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  v_target := CASE WHEN coalesce(v_onboarded, false) OR NOT p_allow_pending THEN 'active' ELSE 'pending' END;
  -- Use the site's own spelling of the position when it has one, so the person lands in that group.
  SELECT r.role_label INTO v_role FROM location_requirements r WHERE r.location_id = p_location AND lower(trim(r.role_label)) = lower(trim(coalesce(p_role, ''))) LIMIT 1;
  v_role := coalesce(v_role, nullif(trim(coalesce(p_role, '')), ''));
  BEGIN
    SELECT * INTO v_row FROM location_assignments WHERE location_id = p_location AND personnel_id = p_person FOR UPDATE;
    v_has := FOUND;
    IF v_has AND v_row.status = 'active' AND (v_row.unassigned_at IS NULL OR v_row.unassigned_at > now()) THEN RETURN 'already'; END IF;
    IF v_has AND v_target = 'active' THEN
      UPDATE location_assignments SET status = 'active', unassigned_at = NULL, assigned_at = now(), assigned_by = coalesce(p_by, assigned_by),
        role_label = coalesce(v_role, role_label), source_application_id = coalesce(p_application, source_application_id) WHERE id = v_row.id;
    ELSIF v_has THEN
      -- Pending keeps the earlier dates: past days stay on old sheets, and the closed window keeps the person off today's lists.
      UPDATE location_assignments SET status = 'pending', unassigned_at = least(coalesce(unassigned_at, now()), now()), assigned_by = coalesce(p_by, assigned_by),
        role_label = coalesce(v_role, role_label), source_application_id = coalesce(p_application, source_application_id) WHERE id = v_row.id;
    ELSE
      INSERT INTO location_assignments (location_id, personnel_id, role_label, status, assigned_by, assigned_at, unassigned_at, source_application_id)
      VALUES (p_location, p_person, v_role, v_target, p_by,
        CASE WHEN v_target = 'active' THEN now() ELSE '1970-01-01T00:00:00Z'::timestamptz END,
        CASE WHEN v_target = 'active' THEN NULL ELSE '1970-01-01T00:00:00Z'::timestamptz END, p_application);
    END IF;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'Demobilization required%' THEN RETURN 'full'; END IF;
    RAISE;
  END;
  RETURN v_target;
END $fn$;
REVOKE ALL ON FUNCTION public._place_on_site(uuid, uuid, text, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Before an approval is saved: which site it will land on, and the choices when the request has none.
CREATE OR REPLACE FUNCTION public.approval_site_options(p_application_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_out jsonb;
BEGIN
  IF NOT public._is_staff_manager() THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'application_id', a.id,
      'name', trim(coalesce(ap.first_name,'')||' '||coalesce(ap.last_name,'')),
      'request_id', t.id, 'request_title', coalesce(nullif(trim(t.title),''), 'This posting'),
      'project_id', t.project_id, 'project_name', pr.name,
      'location_id', t.location_id, 'location_name', (SELECT l.name FROM project_locations l WHERE l.id = t.location_id),
      'sites', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name) ORDER BY l.sort_order, l.name)
                         FROM project_locations l WHERE l.project_id = t.project_id AND l.status = 'active'), '[]'::jsonb))), '[]'::jsonb)
  INTO v_out
  FROM applications a JOIN applicants ap ON ap.id = a.applicant_id
  JOIN job_postings jp ON jp.id = a.job_posting_id JOIN project_task_orders t ON t.id = jp.task_order_id
  LEFT JOIN projects pr ON pr.id = t.project_id
  WHERE a.id = ANY(p_application_ids);
  RETURN v_out;
END $fn$;
REVOKE ALL ON FUNCTION public.approval_site_options(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approval_site_options(uuid[]) TO authenticated;

-- Approve -> roster: project roster always, site roster when the request (or staff, or the only active site) names one.
CREATE OR REPLACE FUNCTION public.place_approved_application(p_application_id uuid, p_personnel_id uuid DEFAULT NULL, p_location_id uuid DEFAULT NULL, p_project_only boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_status text; v_applicant uuid; v_project uuid; v_req_loc uuid; v_role text; v_person uuid; v_loc uuid; v_n int;
  v_project_name text; v_loc_name text; v_site text; v_added boolean := false; v_closed boolean;
BEGIN
  IF NOT public._is_staff_manager() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  SELECT a.status::text, a.applicant_id, t.project_id, t.location_id, tp.position_label
    INTO v_status, v_applicant, v_project, v_req_loc, v_role
  FROM applications a LEFT JOIN job_postings jp ON jp.id = a.job_posting_id
  LEFT JOIN project_task_orders t ON t.id = jp.task_order_id
  LEFT JOIN task_order_positions tp ON tp.id = a.position_id
  WHERE a.id = p_application_id;
  IF v_applicant IS NULL THEN RAISE EXCEPTION 'Application not found'; END IF;
  IF v_status <> 'approved' THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_approved'); END IF;
  IF v_project IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_project'); END IF;

  IF p_personnel_id IS NOT NULL THEN
    SELECT id INTO v_person FROM personnel WHERE id = p_personnel_id AND deleted_at IS NULL;
  ELSE
    SELECT id INTO v_person FROM personnel WHERE applicant_id = v_applicant AND deleted_at IS NULL AND merged_into_id IS NULL ORDER BY created_at DESC LIMIT 1;
  END IF;
  IF v_person IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_worker'); END IF;

  SELECT name, (deleted_at IS NOT NULL OR archived_at IS NOT NULL OR status::text = 'completed' OR stage::text IN ('complete','canceled'))
    INTO v_project_name, v_closed FROM projects WHERE id = v_project;
  IF coalesce(v_closed, true) THEN RETURN jsonb_build_object('ok', false, 'reason', 'project_closed', 'project_name', v_project_name); END IF;

  IF NOT EXISTS (SELECT 1 FROM personnel_project_assignments WHERE personnel_id = v_person AND project_id = v_project AND status = 'active') THEN
    INSERT INTO personnel_project_assignments (personnel_id, project_id, assigned_by, work_classification)
    VALUES (v_person, v_project, auth.uid(), v_role) ON CONFLICT (personnel_id, project_id) WHERE status = 'active' DO NOTHING;
    v_added := true;
  END IF;

  v_loc := v_req_loc;
  IF v_loc IS NULL AND NOT coalesce(p_project_only, false) THEN
    IF p_location_id IS NOT NULL THEN
      SELECT id INTO v_loc FROM project_locations WHERE id = p_location_id AND project_id = v_project;
      IF v_loc IS NULL THEN RAISE EXCEPTION 'That site belongs to a different project' USING ERRCODE = '23514'; END IF;
    ELSE
      SELECT count(*), (array_agg(id))[1] INTO v_n, v_loc FROM project_locations WHERE project_id = v_project AND status = 'active';
      IF v_n <> 1 THEN v_loc := NULL; END IF;
    END IF;
  END IF;

  IF v_loc IS NOT NULL THEN
    SELECT name INTO v_loc_name FROM project_locations WHERE id = v_loc;
    v_site := public._place_on_site(v_loc, v_person, v_role, auth.uid(), p_application_id, true);
  END IF;

  INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
  VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'approval_roster_placement', 'personnel', v_person, '{}'::jsonb,
    jsonb_build_object('project_id', v_project, 'project_added', v_added, 'location_id', v_loc, 'site_status', v_site, 'role_label', v_role),
    jsonb_build_object('application_id', p_application_id, 'applicant_id', v_applicant, 'project_name', v_project_name, 'location_name', v_loc_name), true);

  RETURN jsonb_build_object('ok', true, 'personnel_id', v_person, 'project_id', v_project, 'project_name', v_project_name, 'project_added', v_added,
    'location_id', v_loc, 'location_name', v_loc_name, 'site_status', v_site, 'role_label', v_role);
END $fn$;
REVOKE ALL ON FUNCTION public.place_approved_application(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_approved_application(uuid, uuid, uuid, boolean) TO authenticated;

-- Onboarding finished: pending site rows become active from now. A full or closed site leaves the row pending for staff to see.
CREATE OR REPLACE FUNCTION public.activate_pending_site_assignments() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE r record;
BEGIN
  IF (NEW.onboarding_completed_at IS NOT NULL OR NEW.onboarding_status = 'completed')
     AND NOT (OLD.onboarding_completed_at IS NOT NULL OR coalesce(OLD.onboarding_status, '') = 'completed') THEN
    FOR r IN SELECT la.id FROM location_assignments la JOIN project_locations pl ON pl.id = la.location_id
             WHERE la.personnel_id = NEW.id AND la.status = 'pending' AND pl.status NOT IN ('closed','complete') LOOP
      BEGIN
        UPDATE location_assignments SET status = 'active', assigned_at = now(), unassigned_at = NULL WHERE id = r.id;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END LOOP;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.activate_pending_site_assignments() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_activate_pending_site_assignments ON public.personnel;
CREATE TRIGGER trg_activate_pending_site_assignments AFTER UPDATE OF onboarding_status, onboarding_completed_at ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.activate_pending_site_assignments();

-- An approval that is reversed takes its still-pending site row with it (rows already active are a staff decision).
CREATE OR REPLACE FUNCTION public.drop_pending_on_unapprove() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  UPDATE location_assignments SET status = 'unassigned', unassigned_at = least(coalesce(unassigned_at, now()), now())
  WHERE source_application_id = NEW.id AND status = 'pending';
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.drop_pending_on_unapprove() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_drop_pending_on_unapprove ON public.applications;
CREATE TRIGGER trg_drop_pending_on_unapprove AFTER UPDATE OF status ON public.applications
  FOR EACH ROW WHEN (OLD.status::text = 'approved' AND NEW.status::text <> 'approved') EXECUTE FUNCTION public.drop_pending_on_unapprove();

-- Join-link approvals: project roster as before, plus the site named on the request (restores an ended row). They stay active at once: these people punch the same day.
CREATE OR REPLACE FUNCTION public.ensure_approved_join_roster() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$ BEGIN
 IF NEW.status='approved' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.matched_personnel_id IS NOT NULL THEN
  INSERT INTO public.personnel_project_assignments(project_id,personnel_id,assigned_by) SELECT NEW.project_id,NEW.matched_personnel_id,NEW.decided_by WHERE NOT EXISTS(SELECT 1 FROM public.personnel_project_assignments a WHERE a.project_id=NEW.project_id AND a.personnel_id=NEW.matched_personnel_id AND a.status='active') ON CONFLICT(personnel_id,project_id) WHERE status='active' DO NOTHING;
  IF NEW.location_id IS NOT NULL THEN
    PERFORM public._place_on_site(NEW.location_id, NEW.matched_personnel_id, (SELECT role_label FROM public.project_join_tokens WHERE id = NEW.token_id), NEW.decided_by, NULL, false);
  END IF;
 END IF; RETURN NEW; END $fn$;