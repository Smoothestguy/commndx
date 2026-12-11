CREATE TABLE public.agency_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  personnel_id uuid NOT NULL REFERENCES public.personnel(id),
  position_label text NOT NULL,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'not_approved', 'withdrawn', 'unassigned')),
  attested jsonb NOT NULL DEFAULT '[]'::jsonb, ff_checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  proposed_by uuid, proposed_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid, decided_at timestamptz, decision_reason text, shared_note text,
  unassign_requested_at timestamptz, unassign_requested_by uuid, unassign_note text,
  unassigned_at timestamptz, unassigned_by uuid
);
CREATE UNIQUE INDEX agency_proposals_live ON public.agency_proposals (task_order_id, personnel_id) WHERE status IN ('proposed', 'approved');
CREATE INDEX agency_proposals_vendor ON public.agency_proposals (vendor_id, status);
CREATE INDEX agency_proposals_personnel ON public.agency_proposals (personnel_id);
GRANT SELECT ON public.agency_proposals TO authenticated;
GRANT ALL ON public.agency_proposals TO service_role;
ALTER TABLE public.agency_proposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read agency proposals" ON public.agency_proposals FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY agency_portal_no_direct_access ON public.agency_proposals AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

-- Requirements of one worker on one task order: met or missing, and why.
CREATE FUNCTION public._agency_worker_reqs(p_task_order uuid, p_personnel uuid, p_attested jsonb, p_ff jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label,
    'how', CASE WHEN COALESCE(p_ff, '[]'::jsonb) ? r.key THEN 'ff'
                WHEN r.key = 'gov_id' AND EXISTS (SELECT 1 FROM public.personnel_documents d WHERE d.personnel_id = p_personnel AND d.document_type = 'government_id') THEN 'profile'
                WHEN r.key = 'certifications' AND EXISTS (SELECT 1 FROM public.personnel_certifications c WHERE c.personnel_id = p_personnel AND (c.expiry_date IS NULL OR c.expiry_date >= current_date)) THEN 'profile'
                WHEN r.key <> 'gov_id' AND COALESCE(p_attested, '[]'::jsonb) ? r.key THEN 'agency'
                ELSE NULL END) ORDER BY r.sort, r.key), '[]'::jsonb)
  FROM public.agency_requirements r WHERE r.task_order_id = p_task_order AND r.scope = 'worker';
$fn$;
CREATE FUNCTION public._agency_reqs_met(p jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $fn$
  SELECT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p, '[]'::jsonb)) x WHERE x.value->>'how' IS NULL);
$fn$;
-- Where the person stands on that site's roster right now.
CREATE FUNCTION public._agency_roster_state(p_location uuid, p_personnel uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE WHEN a.status = 'active' AND (a.unassigned_at IS NULL OR a.unassigned_at > now()) THEN 'active' WHEN a.status = 'pending' THEN 'pending' ELSE 'off' END
    FROM public.location_assignments a WHERE a.location_id = p_location AND a.personnel_id = p_personnel;
$fn$;
-- Put an approved agency worker on the site roster: active when every requirement is met, otherwise pending.
CREATE FUNCTION public._agency_place(p_location uuid, p_person uuid, p_role text, p_by uuid, p_active boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_loc_status text; v_row public.location_assignments%ROWTYPE; v_role text; v_target text := CASE WHEN p_active THEN 'active' ELSE 'pending' END;
BEGIN
  SELECT status INTO v_loc_status FROM public.project_locations WHERE id = p_location;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF v_loc_status IN ('closed', 'complete') THEN RETURN 'closed'; END IF;
  SELECT r.role_label INTO v_role FROM public.location_requirements r WHERE r.location_id = p_location AND lower(trim(r.role_label)) = lower(trim(COALESCE(p_role, ''))) LIMIT 1;
  v_role := COALESCE(v_role, NULLIF(trim(COALESCE(p_role, '')), ''));
  BEGIN
    SELECT * INTO v_row FROM public.location_assignments WHERE location_id = p_location AND personnel_id = p_person FOR UPDATE;
    IF FOUND AND v_row.status = 'active' AND (v_row.unassigned_at IS NULL OR v_row.unassigned_at > now()) THEN RETURN 'active'; END IF;
    IF FOUND AND v_target = 'active' THEN
      UPDATE public.location_assignments SET status = 'active', unassigned_at = NULL, assigned_at = now(), assigned_by = COALESCE(p_by, assigned_by), role_label = COALESCE(v_role, role_label) WHERE id = v_row.id;
    ELSIF FOUND THEN
      UPDATE public.location_assignments SET status = 'pending', unassigned_at = least(COALESCE(unassigned_at, now()), now()), assigned_by = COALESCE(p_by, assigned_by), role_label = COALESCE(v_role, role_label) WHERE id = v_row.id;
    ELSE
      INSERT INTO public.location_assignments (location_id, personnel_id, role_label, status, assigned_by, assigned_at, unassigned_at)
      VALUES (p_location, p_person, v_role, v_target, p_by,
        CASE WHEN v_target = 'active' THEN now() ELSE '1970-01-01T00:00:00Z'::timestamptz END,
        CASE WHEN v_target = 'active' THEN NULL ELSE '1970-01-01T00:00:00Z'::timestamptz END);
    END IF;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'Demobilization required%' THEN RETURN 'full'; END IF;
    RAISE;
  END;
  RETURN v_target;
END $fn$;
CREATE FUNCTION public._agency_staff_bell(p_vendor uuid, p_title text, p_message text, p_type text, p_related uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF (SELECT name FROM public.vendors WHERE id = p_vendor) LIKE 'ZZ TEST%' THEN RETURN; END IF;
  INSERT INTO public.admin_notifications (user_id, title, message, notification_type, is_read, priority, link_url, related_id, group_key)
  SELECT DISTINCT r.user_id, p_title, p_message, p_type, false, 'normal', '/vendors/' || p_vendor || '?tab=agency', p_related, p_type || '_' || p_related
    FROM public.user_roles r WHERE r.role IN ('admin', 'manager');
END $fn$;
CREATE FUNCTION public._agency_audit(p_action text, p_proposal uuid, p_meta jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $fn$
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), p_action, 'agency_proposal', p_proposal, true, p_meta);
$fn$;

-- Agency side -------------------------------------------------------------------------------------------------
CREATE FUNCTION public.agency_proposals_portal(p_task_order uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; docs jsonb;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  docs := public._agency_company_docs(t.id);
  RETURN jsonb_build_object(
    'blocked', CASE WHEN t.status = 'closed' THEN 'closed'
                    WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(docs) d WHERE NOT (d.value->>'on_file')::boolean) THEN 'documents' ELSE NULL END,
    'positions', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', p.label, 'headcount', p.headcount,
        'filled', (SELECT count(*) FROM public.agency_proposals x WHERE x.task_order_id = t.id AND x.position_label = p.label AND x.status IN ('proposed', 'approved'))) ORDER BY p.sort, p.label)
      FROM public.agency_task_order_positions p WHERE p.task_order_id = t.id), '[]'::jsonb),
    'worker_requirements', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label) ORDER BY r.sort, r.key) FROM public.agency_requirements r WHERE r.task_order_id = t.id AND r.scope = 'worker'), '[]'::jsonb),
    'proposals', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'personnel_id', x.personnel_id, 'name', btrim(p.first_name || ' ' || p.last_name), 'position', x.position_label,
        'status', x.status, 'shared_note', CASE WHEN x.status = 'not_approved' THEN x.shared_note END, 'proposed_at', x.proposed_at, 'decided_at', x.decided_at,
        'roster', CASE WHEN x.status = 'approved' THEN public._agency_roster_state(t.location_id, x.personnel_id) END,
        'unassign_requested', x.status = 'approved' AND x.unassign_requested_at IS NOT NULL,
        'requirements', public._agency_worker_reqs(t.id, x.personnel_id, x.attested, x.ff_checks)) ORDER BY x.proposed_at DESC)
      FROM public.agency_proposals x JOIN public.personnel p ON p.id = x.personnel_id WHERE x.task_order_id = t.id AND x.vendor_id = vid), '[]'::jsonb),
    'team', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', btrim(p.first_name || ' ' || p.last_name)) ORDER BY p.last_name, p.first_name)
      FROM public.personnel p WHERE p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND p.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM public.agency_proposals x WHERE x.task_order_id = t.id AND x.personnel_id = p.id AND x.status IN ('proposed', 'approved'))), '[]'::jsonb));
END $fn$;

CREATE FUNCTION public.agency_propose(p_task_order uuid, p_position text, p_personnel uuid, p_attested jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; hc int; pname text; att jsonb; v_id uuid;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid FOR UPDATE;
  IF NOT FOUND OR t.current_version = 0 OR t.status = 'cancelled' THEN RAISE EXCEPTION 'Task order not found'; END IF;
  IF t.status = 'closed' THEN RAISE EXCEPTION 'This task order is closed'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public._agency_company_docs(t.id)) d WHERE NOT (d.value->>'on_file')::boolean) THEN RAISE EXCEPTION 'Your company documents must be on file before you propose workers'; END IF;
  SELECT headcount INTO hc FROM public.agency_task_order_positions WHERE task_order_id = t.id AND label = p_position;
  IF hc IS NULL THEN RAISE EXCEPTION 'Position not found'; END IF;
  SELECT btrim(first_name || ' ' || last_name) INTO pname FROM public.personnel WHERE id = p_personnel AND vendor_id = vid AND deleted_at IS NULL AND merged_into_id IS NULL AND status = 'active';
  IF pname IS NULL THEN RAISE EXCEPTION 'Person not found'; END IF;
  IF EXISTS (SELECT 1 FROM public.agency_proposals WHERE task_order_id = t.id AND personnel_id = p_personnel AND status IN ('proposed', 'approved')) THEN RAISE EXCEPTION '% is already on this task order', pname; END IF;
  IF (SELECT count(*) FROM public.agency_proposals WHERE task_order_id = t.id AND position_label = p_position AND status IN ('proposed', 'approved')) >= hc THEN RAISE EXCEPTION 'This position is full (% of %)', hc, hc; END IF;
  -- Only requirements of this task order can be confirmed, and never the government ID (that comes from the worker).
  SELECT COALESCE(jsonb_agg(r.key), '[]'::jsonb) INTO att FROM public.agency_requirements r
   WHERE r.task_order_id = t.id AND r.scope = 'worker' AND r.key <> 'gov_id' AND jsonb_typeof(COALESCE(p_attested, '[]'::jsonb)) = 'array' AND p_attested ? r.key;
  INSERT INTO public.agency_proposals (task_order_id, vendor_id, personnel_id, position_label, attested, proposed_by) VALUES (t.id, vid, p_personnel, p_position, att, auth.uid()) RETURNING id INTO v_id;
  PERFORM public._agency_audit('agency_worker_proposed', v_id, jsonb_build_object('vendor_id', vid, 'task_order_id', t.id, 'personnel_id', p_personnel, 'position', p_position, 'attested', att));
  PERFORM public._agency_staff_bell(vid, 'Agency proposal to review: ' || (SELECT name FROM public.vendors WHERE id = vid),
    pname || ' was proposed as ' || p_position || ' on ' || t.number || '.', 'agency_proposal', t.id);
  RETURN jsonb_build_object('id', v_id);
END $fn$;

CREATE FUNCTION public.agency_proposal_withdraw(p_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  UPDATE public.agency_proposals SET status = 'withdrawn', decided_at = now() WHERE id = p_id AND vendor_id = vid AND status = 'proposed';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only a proposal that is still waiting can be withdrawn'; END IF;
  PERFORM public._agency_audit('agency_proposal_withdrawn', p_id, jsonb_build_object('vendor_id', vid));
  RETURN jsonb_build_object('ok', true);
END $fn$;

CREATE FUNCTION public.agency_unassign_request(p_id uuid, p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); x public.agency_proposals; pname text;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  UPDATE public.agency_proposals SET unassign_requested_at = now(), unassign_requested_by = auth.uid(), unassign_note = NULLIF(left(btrim(COALESCE(p_note, '')), 500), '')
   WHERE id = p_id AND vendor_id = vid AND status = 'approved' AND unassign_requested_at IS NULL RETURNING * INTO x;
  IF NOT FOUND THEN RAISE EXCEPTION 'This person is not approved on the task order, or a request is already waiting'; END IF;
  SELECT btrim(first_name || ' ' || last_name) INTO pname FROM public.personnel WHERE id = x.personnel_id;
  PERFORM public._agency_audit('agency_unassign_requested', p_id, jsonb_build_object('vendor_id', vid, 'note', x.unassign_note));
  PERFORM public._agency_staff_bell(vid, 'Agency asks to unassign a worker: ' || (SELECT name FROM public.vendors WHERE id = vid),
    'Request to unassign ' || pname || ' (' || x.position_label || ').' || COALESCE(' Note: ' || x.unassign_note, ''), 'agency_unassign', x.task_order_id);
  RETURN jsonb_build_object('ok', true);
END $fn$;

-- FF side ------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.agency_proposals_staff(p_vendor uuid DEFAULT NULL, p_location uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RETURN '[]'::jsonb; END IF;
  IF p_vendor IS NULL AND p_location IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x.id, 'task_order_id', t.id, 'task_order_number', t.number, 'vendor_id', t.vendor_id, 'vendor_name', v.name,
      'location_id', t.location_id, 'location_name', l.name, 'personnel_id', x.personnel_id, 'name', btrim(p.first_name || ' ' || p.last_name),
      'position', x.position_label, 'status', x.status, 'proposed_at', x.proposed_at, 'decided_at', x.decided_at, 'decision_reason', x.decision_reason, 'shared_note', x.shared_note,
      'roster', CASE WHEN x.status = 'approved' THEN public._agency_roster_state(t.location_id, x.personnel_id) END,
      'unassign_requested_at', CASE WHEN x.status = 'approved' THEN x.unassign_requested_at END, 'unassign_note', x.unassign_note,
      'profile_missing', COALESCE((SELECT jsonb_agg(g.gap ORDER BY g.ord) FROM public._profile_gaps_core('personnel', x.personnel_id, NULL) g WHERE g.level = 'required' AND g.gap NOT IN ('availability', 'work_auth', 'email')), '[]'::jsonb),
      'requirements', public._agency_worker_reqs(t.id, x.personnel_id, x.attested, x.ff_checks))
      ORDER BY (x.status = 'proposed') DESC, (x.unassign_requested_at IS NOT NULL AND x.status = 'approved') DESC, x.proposed_at DESC)
    FROM public.agency_proposals x JOIN public.agency_task_orders t ON t.id = x.task_order_id JOIN public.vendors v ON v.id = t.vendor_id
    JOIN public.project_locations l ON l.id = t.location_id JOIN public.personnel p ON p.id = x.personnel_id
    WHERE (p_vendor IS NULL OR t.vendor_id = p_vendor) AND (p_location IS NULL OR t.location_id = p_location) AND x.status <> 'withdrawn'), '[]'::jsonb);
END $fn$;

CREATE FUNCTION public.agency_proposal_decide(p_id uuid, p_approve boolean, p_reason text, p_shared_note text, p_ff_checks jsonb DEFAULT '[]'::jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE x public.agency_proposals; t public.agency_task_orders; ff jsonb; met boolean; placed text;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO x FROM public.agency_proposals WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR x.status <> 'proposed' THEN RAISE EXCEPTION 'This proposal was already decided or withdrawn'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = x.task_order_id;
  IF NOT p_approve THEN
    IF length(btrim(COALESCE(p_reason, ''))) < 2 THEN RAISE EXCEPTION 'Add a reason (kept internal)'; END IF;
    UPDATE public.agency_proposals SET status = 'not_approved', decided_by = auth.uid(), decided_at = now(), decision_reason = left(btrim(p_reason), 1000),
      shared_note = NULLIF(left(btrim(COALESCE(p_shared_note, '')), 500), '') WHERE id = p_id;
    PERFORM public._agency_audit('agency_proposal_not_approved', p_id, jsonb_build_object('vendor_id', x.vendor_id, 'personnel_id', x.personnel_id, 'shared', NULLIF(btrim(COALESCE(p_shared_note, '')), '') IS NOT NULL));
    RETURN jsonb_build_object('status', 'not_approved');
  END IF;
  IF t.status IN ('closed', 'cancelled') THEN RAISE EXCEPTION 'This task order is closed'; END IF;
  IF (SELECT vendor_id FROM public.personnel WHERE id = x.personnel_id AND deleted_at IS NULL) IS DISTINCT FROM x.vendor_id THEN RAISE EXCEPTION 'This person no longer belongs to that agency'; END IF;
  SELECT COALESCE(jsonb_agg(r.key), '[]'::jsonb) INTO ff FROM public.agency_requirements r
   WHERE r.task_order_id = t.id AND r.scope = 'worker' AND jsonb_typeof(COALESCE(p_ff_checks, '[]'::jsonb)) = 'array' AND p_ff_checks ? r.key;
  met := public._agency_reqs_met(public._agency_worker_reqs(t.id, x.personnel_id, x.attested, ff));
  placed := public._agency_place(t.location_id, x.personnel_id, x.position_label, auth.uid(), met);
  IF placed = 'full' THEN RAISE EXCEPTION 'The site''s customer authorization is full. Raise it or demobilize someone before approving.'; END IF;
  IF placed IN ('missing', 'closed') THEN RAISE EXCEPTION 'This site is closed'; END IF;
  UPDATE public.agency_proposals SET status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = NULLIF(left(btrim(COALESCE(p_reason, '')), 1000), ''), ff_checks = ff WHERE id = p_id;
  PERFORM public._agency_audit('agency_proposal_approved', p_id, jsonb_build_object('vendor_id', x.vendor_id, 'personnel_id', x.personnel_id, 'roster', placed, 'ff_checks', ff));
  RETURN jsonb_build_object('status', 'approved', 'roster', placed);
END $fn$;

-- FF ticks requirements after approval; the worker becomes active once nothing is missing.
CREATE FUNCTION public.agency_proposal_checks(p_id uuid, p_ff_checks jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE x public.agency_proposals; t public.agency_task_orders; ff jsonb; met boolean; placed text;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO x FROM public.agency_proposals WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR x.status NOT IN ('proposed', 'approved') THEN RAISE EXCEPTION 'This proposal is closed'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = x.task_order_id;
  SELECT COALESCE(jsonb_agg(r.key), '[]'::jsonb) INTO ff FROM public.agency_requirements r
   WHERE r.task_order_id = t.id AND r.scope = 'worker' AND jsonb_typeof(COALESCE(p_ff_checks, '[]'::jsonb)) = 'array' AND p_ff_checks ? r.key;
  UPDATE public.agency_proposals SET ff_checks = ff WHERE id = p_id;
  met := public._agency_reqs_met(public._agency_worker_reqs(t.id, x.personnel_id, x.attested, ff));
  IF x.status = 'approved' AND met AND public._agency_roster_state(t.location_id, x.personnel_id) = 'pending' THEN
    placed := public._agency_place(t.location_id, x.personnel_id, x.position_label, auth.uid(), true);
    IF placed = 'full' THEN RAISE EXCEPTION 'The site''s customer authorization is full. Raise it or demobilize someone before this person can become active.'; END IF;
  END IF;
  PERFORM public._agency_audit('agency_proposal_checks', p_id, jsonb_build_object('vendor_id', x.vendor_id, 'ff_checks', ff, 'roster', placed));
  RETURN jsonb_build_object('met', met, 'roster', COALESCE(placed, public._agency_roster_state(t.location_id, x.personnel_id)));
END $fn$;

CREATE FUNCTION public.agency_unassign_decide(p_id uuid, p_confirm boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE x public.agency_proposals; t public.agency_task_orders;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO x FROM public.agency_proposals WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR x.status <> 'approved' THEN RAISE EXCEPTION 'This person is not approved on the task order'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = x.task_order_id;
  IF NOT p_confirm THEN
    UPDATE public.agency_proposals SET unassign_requested_at = NULL, unassign_requested_by = NULL, unassign_note = NULL WHERE id = p_id;
    PERFORM public._agency_audit('agency_unassign_declined', p_id, jsonb_build_object('vendor_id', x.vendor_id));
    RETURN jsonb_build_object('status', 'approved');
  END IF;
  UPDATE public.location_assignments SET status = 'unassigned', unassigned_at = now()
   WHERE location_id = t.location_id AND personnel_id = x.personnel_id AND (status = 'pending' OR (status = 'active' AND (unassigned_at IS NULL OR unassigned_at > now())));
  UPDATE public.agency_proposals SET status = 'unassigned', unassigned_at = now(), unassigned_by = auth.uid() WHERE id = p_id;
  PERFORM public._agency_audit('agency_worker_unassigned', p_id, jsonb_build_object('vendor_id', x.vendor_id, 'personnel_id', x.personnel_id, 'requested_by_agency', x.unassign_requested_at IS NOT NULL));
  RETURN jsonb_build_object('status', 'unassigned');
END $fn$;

-- Counts for the site page and the vendor's Agency tab.
CREATE FUNCTION public.agency_proposal_counts(p_task_order uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object(
    'proposed', count(*) FILTER (WHERE x.status = 'proposed'),
    'approved', count(*) FILTER (WHERE x.status = 'approved'),
    'active', count(*) FILTER (WHERE x.status = 'approved' AND public._agency_roster_state(t.location_id, x.personnel_id) = 'active'),
    'unassign_requests', count(*) FILTER (WHERE x.status = 'approved' AND x.unassign_requested_at IS NOT NULL))
  FROM public.agency_task_orders t LEFT JOIN public.agency_proposals x ON x.task_order_id = t.id WHERE t.id = p_task_order
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
$fn$;

REVOKE ALL ON FUNCTION public._agency_worker_reqs(uuid, uuid, jsonb, jsonb), public._agency_reqs_met(jsonb), public._agency_roster_state(uuid, uuid), public._agency_place(uuid, uuid, text, uuid, boolean),
  public._agency_staff_bell(uuid, text, text, text, uuid), public._agency_audit(text, uuid, jsonb),
  public.agency_proposals_portal(uuid), public.agency_propose(uuid, text, uuid, jsonb), public.agency_proposal_withdraw(uuid), public.agency_unassign_request(uuid, text),
  public.agency_proposals_staff(uuid, uuid), public.agency_proposal_decide(uuid, boolean, text, text, jsonb), public.agency_proposal_checks(uuid, jsonb), public.agency_unassign_decide(uuid, boolean),
  public.agency_proposal_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._agency_worker_reqs(uuid, uuid, jsonb, jsonb), public._agency_reqs_met(jsonb), public._agency_roster_state(uuid, uuid), public._agency_place(uuid, uuid, text, uuid, boolean),
  public._agency_staff_bell(uuid, text, text, text, uuid), public._agency_audit(text, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_proposals_portal(uuid), public.agency_propose(uuid, text, uuid, jsonb), public.agency_proposal_withdraw(uuid), public.agency_unassign_request(uuid, text),
  public.agency_proposals_staff(uuid, uuid), public.agency_proposal_decide(uuid, boolean, text, text, jsonb), public.agency_proposal_checks(uuid, jsonb), public.agency_unassign_decide(uuid, boolean),
  public.agency_proposal_counts(uuid) TO authenticated, service_role;