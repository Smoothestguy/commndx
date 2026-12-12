ALTER TABLE public.assignment_checkins
  ADD COLUMN IF NOT EXISTS approval_text_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS approval_text_sent_at timestamptz;
CREATE INDEX IF NOT EXISTS assignment_checkins_approval_text_due_idx ON public.assignment_checkins (approval_text_due_at) WHERE approval_text_due_at IS NOT NULL AND approval_text_sent_at IS NULL;

-- Approve someone unassigned for not checking in: back on the site's roster as checked in (status "kept").
-- Asked to be put back: no 2-hour limit, but the site and project must be open and the person must not be active
-- on another site for the same dates. Otherwise the 2-hour limit stays. p_check_only answers without changing anything.
CREATE OR REPLACE FUNCTION public.checkin_approve(p_checkin uuid, p_check_only boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c record; l record; pr record; v_name text; v_other text; v_requested boolean; v_end date;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) THEN
    RAISE EXCEPTION 'Only an admin or manager can approve' USING ERRCODE = '42501';
  END IF;
  IF p_check_only THEN SELECT * INTO c FROM assignment_checkins WHERE id = p_checkin;
  ELSE SELECT * INTO c FROM assignment_checkins WHERE id = p_checkin FOR UPDATE; END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check-in not found'; END IF;
  IF c.status <> 'unassigned_no_checkin' THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_unassigned'); END IF;
  v_requested := c.reinstate_requested_at IS NOT NULL;
  SELECT id, name, status, project_id, demobe_date INTO l FROM project_locations WHERE id = c.location_id;
  SELECT id, status::text AS status, stage::text AS stage INTO pr FROM projects WHERE id = l.project_id;
  IF l.status IN ('closed', 'complete') THEN RETURN jsonb_build_object('ok', false, 'reason', 'site_closed'); END IF;
  IF pr.status = 'completed' OR pr.stage IN ('complete', 'canceled') THEN RETURN jsonb_build_object('ok', false, 'reason', 'project_closed'); END IF;
  IF v_requested THEN
    v_end := COALESCE(l.demobe_date, 'infinity'::date);
    SELECT l2.name INTO v_other
      FROM location_assignments la JOIN project_locations l2 ON l2.id = la.location_id
     WHERE la.personnel_id = c.personnel_id AND la.location_id <> c.location_id AND la.status = 'active'
       AND (la.unassigned_at IS NULL OR la.unassigned_at > now()) AND l2.status NOT IN ('closed', 'complete')
       AND COALESCE(la.report_date, l2.mobe_date, la.assigned_at::date) <= v_end
       AND COALESCE(la.unassigned_at::date, l2.demobe_date, 'infinity'::date) >= c.start_date
     ORDER BY la.assigned_at DESC LIMIT 1;
    IF v_other IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'other_site', 'site', v_other); END IF;
  ELSIF c.unassigned_at IS NULL OR c.unassigned_at < now() - interval '2 hours' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'too_late');
  END IF;
  IF p_check_only THEN RETURN jsonb_build_object('ok', true, 'requested', v_requested); END IF;

  BEGIN
    UPDATE location_assignments SET status = coalesce(c.prior_assigned_status, 'active'), unassigned_at = NULL WHERE id = c.location_assignment_id AND status = 'unassigned';
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'blocked', 'message', SQLERRM);
  END;
  UPDATE assignment_checkins SET status = 'kept', kept_at = now(), kept_by = auth.uid(), updated_at = now() WHERE id = c.id;
  SELECT trim(coalesce(first_name,'')||' '||coalesce(last_name,'')) INTO v_name FROM personnel WHERE id = c.personnel_id;
  INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
  VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'checkin_approve', 'personnel', c.personnel_id,
    jsonb_build_object('status', 'unassigned_no_checkin'), jsonb_build_object('status', 'kept'),
    jsonb_build_object('personnel_name', v_name, 'location_id', c.location_id, 'location_name', l.name, 'checkin_id', c.id, 'start_date', c.start_date,
      'requested_back', v_requested, 'requested_at', c.reinstate_requested_at), true);
  RETURN jsonb_build_object('ok', true, 'requested', v_requested);
END $function$;
REVOKE ALL ON FUNCTION public.checkin_approve(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkin_approve(uuid, boolean) TO authenticated, service_role;

-- A page that was left open still calls the old name: it now follows the same rules.
CREATE OR REPLACE FUNCTION public.checkin_keep_anyway(p_checkin uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$ SELECT public.checkin_approve(p_checkin, false) $function$;
REVOKE ALL ON FUNCTION public.checkin_keep_anyway(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkin_keep_anyway(uuid) TO authenticated, service_role;