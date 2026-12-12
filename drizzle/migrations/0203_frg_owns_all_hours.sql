-- Owner rule (Dec 12 2026): FRG adds and approves ALL hours. The agency only onboards and assigns its team.

-- 1) A week's state no longer depends on any agency review.
CREATE OR REPLACE FUNCTION public._agency_week_state(p_task_order uuid, p_week_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE w jsonb := public._agency_week(p_task_order, p_week_start); ws date; pub public.agency_week_publications; lines jsonb;
BEGIN
  IF w IS NULL THEN RETURN NULL; END IF;
  ws := (w->>'week_start')::date;
  SELECT * INTO pub FROM public.agency_week_publications WHERE task_order_id = p_task_order AND week_start = ws;
  SELECT COALESCE(jsonb_agg(x.l || jsonb_build_object('review', jsonb_build_object('state', 'none')) ORDER BY x.o), '[]'::jsonb) INTO lines
    FROM jsonb_array_elements(w->'lines') WITH ORDINALITY x(l, o);
  RETURN w || jsonb_build_object('lines', lines, 'published', pub.id IS NOT NULL, 'published_at', pub.published_at,
    'review', jsonb_build_object('to_review', 0, 'approved', 0, 'disputed', 0, 'resolved', 0),
    'ready', (w->>'pending_hours')::numeric = 0 AND (w->>'total')::numeric > 0);
END $function$;

-- 2) The agency's read-only week: hours always, dollars once FRG publishes the week.
CREATE OR REPLACE FUNCTION public.agency_hours_portal(p_task_order uuid, p_week_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; w jsonb; today date;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = t.location_id;
  w := public._agency_week_state(t.id, p_week_start) - '_ids';
  IF NOT (w->>'published')::boolean THEN
    w := w || jsonb_build_object('total', 0, 'lines', COALESCE((SELECT jsonb_agg(x.l || jsonb_build_object('labor', 0, 'per_diem', 0, 'lodging', 0, 'total', 0) ORDER BY x.o)
      FROM jsonb_array_elements(w->'lines') WITH ORDINALITY x(l, o)), '[]'::jsonb));
  END IF;
  RETURN w || jsonb_build_object(
    'week_over', (w->>'week_end')::date < today,
    'can_invoice', false,
    'people', COALESCE((SELECT jsonb_agg(jsonb_build_object('personnel_id', x.personnel_id, 'name', btrim(p.first_name || ' ' || p.last_name), 'position', x.position_label,
        'roster', public._agency_roster_state(t.location_id, x.personnel_id),
        'checkin', (SELECT c.status FROM public.assignment_checkins c WHERE c.location_id = t.location_id AND c.personnel_id = x.personnel_id ORDER BY c.created_at DESC LIMIT 1),
        'arrived_today', EXISTS (SELECT 1 FROM public.assignment_arrivals a WHERE a.location_id = t.location_id AND a.personnel_id = x.personnel_id AND a.work_date = today AND a.arrived_at IS NOT NULL),
        'hours_today', (SELECT COALESCE(sum(e.hours), 0) FROM public.time_entries e WHERE e.personnel_id = x.personnel_id AND e.location_id = t.location_id AND e.entry_date = today AND e.voided_at IS NULL))
        ORDER BY p.last_name, p.first_name)
      FROM public.agency_proposals x JOIN public.personnel p ON p.id = x.personnel_id WHERE x.task_order_id = t.id AND x.status = 'approved'), '[]'::jsonb),
    'invoice', (SELECT jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status, 'total', i.total, 'agency_number', i.agency_number, 'invoice_date', i.invoice_date, 'due_date', i.due_date, 'submitted_at', i.submitted_at, 'decided_at', i.decided_at,
        'shared_note', i.shared_note, 'paid', (SELECT b.status = 'paid' FROM public.vendor_bills b WHERE b.id = i.vendor_bill_id), 'statement', i.statement)
      FROM public.agency_invoices i WHERE i.task_order_id = t.id AND i.week_start = (w->>'week_start')::date ORDER BY (i.status <> 'declined') DESC, i.submitted_at DESC LIMIT 1));
END $function$;

-- 3) FRG creates the weekly statement from FRG-approved hours. An admin approves it afterwards (agency_invoice_decide, unchanged).
CREATE OR REPLACE FUNCTION public.agency_statement_generate(p_task_order uuid, p_week_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.agency_task_orders; w jsonb; ws date; today date; v_id uuid; v_num text; v_net integer;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND current_version > 0 AND status <> 'cancelled' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Issue the task order first'; END IF;
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = t.location_id;
  w := public._agency_week_state(t.id, p_week_start); ws := (w->>'week_start')::date;
  IF EXISTS (SELECT 1 FROM public.agency_invoices WHERE task_order_id = t.id AND week_start = ws AND status <> 'declined') THEN RAISE EXCEPTION 'A statement for this week already exists'; END IF;
  IF (w->>'week_end')::date >= today THEN RAISE EXCEPTION 'This week is not over yet'; END IF;
  IF (w->>'pending_hours')::numeric > 0 THEN RAISE EXCEPTION 'Approve or void the % hours still waiting for this week first', w->>'pending_hours'; END IF;
  IF (w->>'total')::numeric <= 0 THEN RAISE EXCEPTION 'There are no approved hours for this week'; END IF;
  INSERT INTO public.agency_week_publications (task_order_id, vendor_id, week_start, published_by) VALUES (t.id, t.vendor_id, ws, auth.uid())
    ON CONFLICT (task_order_id, week_start) DO NOTHING;
  v_net := COALESCE((SELECT NULLIF(x.snapshot->>'net_days', '')::integer FROM public.agency_task_order_versions x WHERE x.task_order_id = t.id AND x.version = t.current_version), t.net_days, 30);
  v_num := 'AINV-' || lpad(nextval('public.agency_invoice_number_seq')::text, 4, '0');
  INSERT INTO public.agency_invoices (task_order_id, vendor_id, week_start, number, statement, total, submitted_by, invoice_date, net_days, due_date)
  VALUES (t.id, t.vendor_id, ws, v_num, (w - '_ids') || jsonb_build_object('published', true), (w->>'total')::numeric, auth.uid(), today, v_net, today + v_net) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_statement_generated', 'agency_invoice', v_id, v_num, true,
          jsonb_build_object('vendor_id', t.vendor_id, 'task_order', t.number, 'week_start', ws, 'total', w->>'total', 'hours', w->>'hours'));
  PERFORM public._agency_staff_bell(t.vendor_id, 'Agency statement to approve: ' || (SELECT name FROM public.vendors WHERE id = t.vendor_id),
    v_num || ', ' || t.number || ', week of ' || ws || ': $' || to_char((w->>'total')::numeric, 'FM999,999,990.00') || '.', 'agency_invoice', v_id);
  RETURN jsonb_build_object('id', v_id, 'number', v_num, 'invoice_date', today, 'due_date', today + v_net, 'total', (w->>'total')::numeric);
END $function$;
REVOKE ALL ON FUNCTION public.agency_statement_generate(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_statement_generate(uuid, date) TO authenticated;

-- 4) "Question about these hours": a message to FRG staff. It never changes time.
CREATE OR REPLACE FUNCTION public.agency_hours_question(p_task_order uuid, p_week_start date, p_personnel uuid, p_message text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; ws date := date_trunc('week', p_week_start::timestamp)::date;
  v_msg text := left(btrim(regexp_replace(COALESCE(p_message, ''), '\s+', ' ', 'g')), 500); v_name text;
BEGIN
  IF vid IS NULL OR public.agency_role_for(auth.uid()) NOT IN ('agency_coordinator', 'agency_admin') THEN RAISE EXCEPTION 'Not available for this account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  IF length(v_msg) < 5 THEN RAISE EXCEPTION 'Write your question first'; END IF;
  IF p_personnel IS NOT NULL THEN
    SELECT btrim(p.first_name || ' ' || p.last_name) INTO v_name FROM public.personnel p
     WHERE p.id = p_personnel AND p.vendor_id = vid AND EXISTS (SELECT 1 FROM public.agency_proposals x WHERE x.task_order_id = t.id AND x.personnel_id = p.id);
    IF v_name IS NULL THEN RAISE EXCEPTION 'Choose one of your own people on this task order'; END IF;
  END IF;
  PERFORM public._agency_week_audit('agency_hours_question', t.id, jsonb_build_object('vendor_id', vid, 'week_start', ws, 'personnel_id', p_personnel, 'person', v_name, 'message', v_msg));
  PERFORM public._agency_staff_bell(vid, 'Question about hours: ' || (SELECT name FROM public.vendors WHERE id = vid),
    COALESCE(v_name || ', ', '') || t.number || ', week of ' || ws || ': ' || v_msg, 'agency_hours_question', t.id);
  RETURN jsonb_build_object('sent', true);
END $function$;
REVOKE ALL ON FUNCTION public.agency_hours_question(uuid, date, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_hours_question(uuid, date, uuid, text) TO authenticated;

-- 5) The agency can no longer review time or submit an invoice: refused in the function, not granted, and off the portal allow-list.
CREATE OR REPLACE FUNCTION public.agency_week_review(p_task_order uuid, p_week_start date, p_personnel uuid, p_action text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Fairfield Response Group adds and approves all hours. Use "Question about these hours" to ask about them.' USING ERRCODE = '42501';
END $function$;
CREATE OR REPLACE FUNCTION public.agency_invoice_submit(p_task_order uuid, p_week_start date, p_number text, p_total numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Fairfield Response Group creates the weekly statement from its approved hours. You can view and download it.' USING ERRCODE = '42501';
END $function$;
REVOKE ALL ON FUNCTION public.agency_week_review(uuid, date, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agency_invoice_submit(uuid, date, text, numeric) FROM PUBLIC, anon, authenticated;
DELETE FROM public.agency_portal_allowed_calls WHERE fn IN ('agency_week_review', 'agency_invoice_submit');
INSERT INTO public.agency_portal_allowed_calls (fn, min_role) VALUES ('agency_hours_question', 'agency_coordinator') ON CONFLICT (fn) DO UPDATE SET min_role = EXCLUDED.min_role;
COMMENT ON TABLE public.agency_week_reviews IS 'DEPRECATED: agencies no longer approve or dispute time; FRG adds and approves all hours. Questions go through agency_hours_question.';