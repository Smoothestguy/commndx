-- Owner (Dec 11 2026): the task order is the agreement; nobody can be proposed until its current version is signed.
CREATE OR REPLACE FUNCTION public.agency_proposals_portal(p_task_order uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; docs jsonb;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  docs := public._agency_company_docs(t.id);
  RETURN jsonb_build_object(
    'blocked', CASE WHEN t.status = 'closed' THEN 'closed'
                    WHEN t.accepted_version IS DISTINCT FROM t.current_version THEN 'unsigned'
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

CREATE OR REPLACE FUNCTION public.agency_propose(p_task_order uuid, p_position text, p_personnel uuid, p_attested jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; hc int; pname text; att jsonb; v_id uuid;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid FOR UPDATE;
  IF NOT FOUND OR t.current_version = 0 OR t.status = 'cancelled' THEN RAISE EXCEPTION 'Task order not found'; END IF;
  IF t.status = 'closed' THEN RAISE EXCEPTION 'This task order is closed'; END IF;
  IF t.accepted_version IS DISTINCT FROM t.current_version THEN RAISE EXCEPTION 'Your agency admin must sign the current version of this task order before you propose workers'; END IF;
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
