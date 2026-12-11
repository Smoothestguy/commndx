ALTER TABLE public.agency_task_orders ADD COLUMN net_days integer NOT NULL DEFAULT 30 CHECK (net_days BETWEEN 0 AND 180);
ALTER TABLE public.agency_invoices ADD COLUMN invoice_date date, ADD COLUMN net_days integer, ADD COLUMN due_date date;
COMMENT ON COLUMN public.agency_task_orders.payment_terms IS 'Display text only, written from net_days by agency_task_order_save';


CREATE OR REPLACE FUNCTION public._agency_to_snapshot(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'number', t.number, 'title', t.title, 'agency', v.name,
    'site', jsonb_build_object('name', l.name, 'address', l.address, 'city', l.city, 'state', l.state),
    'start_date', t.start_date, 'end_date', t.end_date, 'shifts', t.shifts,
    'positions', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', p.label, 'headcount', p.headcount, 'agency_rate', p.agency_rate, 'ot_multiplier', p.ot_multiplier) ORDER BY p.sort, p.label)
                             FROM public.agency_task_order_positions p WHERE p.task_order_id = t.id), '[]'::jsonb),
    'ot_basis', t.ot_basis, 'ot_after_hours', t.ot_after_hours,
    'per_diem_rate', t.per_diem_rate,
    'lodging', t.lodging, 'lodging_rate', t.lodging_rate, 'lodging_note', t.lodging_note,
    'mob_demob', t.mob_demob, 'mob_demob_amount', t.mob_demob_amount, 'mob_demob_note', t.mob_demob_note,
    'payment_terms', t.payment_terms, 'net_days', t.net_days, 'timesheet_cadence', t.timesheet_cadence, 'terms_text', t.terms_text,
    'company_requirements', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label) ORDER BY r.sort, r.key) FROM public.agency_requirements r WHERE r.task_order_id = t.id AND r.scope = 'company'), '[]'::jsonb),
    'worker_requirements', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label) ORDER BY r.sort, r.key) FROM public.agency_requirements r WHERE r.task_order_id = t.id AND r.scope = 'worker'), '[]'::jsonb))
  FROM public.agency_task_orders t JOIN public.vendors v ON v.id = t.vendor_id JOIN public.project_locations l ON l.id = t.location_id
  WHERE t.id = p_id;
$function$
;

CREATE OR REPLACE FUNCTION public.agency_task_order_save(p_id uuid, p_order jsonb, p_positions jsonb, p_requirements jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid := p_id; v_loc uuid; v_project uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(COALESCE(p_positions, '[]'::jsonb)) <> 'array' OR jsonb_typeof(COALESCE(p_requirements, '[]'::jsonb)) <> 'array'
     OR jsonb_typeof(COALESCE(p_order->'shifts', '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Invalid task order'; END IF;
  IF jsonb_array_length(COALESCE(p_positions, '[]'::jsonb)) > 40 OR jsonb_array_length(COALESCE(p_requirements, '[]'::jsonb)) > 40
     OR jsonb_array_length(COALESCE(p_order->'shifts', '[]'::jsonb)) > 4 THEN RAISE EXCEPTION 'Too many rows'; END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.agency_task_orders (vendor_id, location_id, title, created_by)
    VALUES ((p_order->>'vendor_id')::uuid, (p_order->>'location_id')::uuid, btrim(p_order->>'title'), auth.uid()) RETURNING id, location_id INTO v_id, v_loc;
  ELSE
    SELECT location_id INTO v_loc FROM public.agency_task_orders WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  END IF;
  SELECT project_id INTO v_project FROM public.project_locations WHERE id = v_loc;

  UPDATE public.agency_task_orders SET
    title = btrim(p_order->>'title'),
    start_date = NULLIF(p_order->>'start_date', '')::date, end_date = NULLIF(p_order->>'end_date', '')::date,
    shifts = COALESCE(p_order->'shifts', '[]'::jsonb),
    ot_basis = COALESCE(NULLIF(p_order->>'ot_basis', ''), 'weekly'),
    ot_after_hours = COALESCE(NULLIF(p_order->>'ot_after_hours', '')::numeric, CASE WHEN p_order->>'ot_basis' = 'daily' THEN 8 ELSE 40 END),
    per_diem_rate = NULLIF(p_order->>'per_diem_rate', '')::numeric,
    lodging = COALESCE(NULLIF(p_order->>'lodging', ''), 'not_included'), lodging_rate = NULLIF(p_order->>'lodging_rate', '')::numeric, lodging_note = NULLIF(btrim(COALESCE(p_order->>'lodging_note', '')), ''),
    mob_demob = COALESCE(NULLIF(p_order->>'mob_demob', ''), 'not_paid'), mob_demob_amount = NULLIF(p_order->>'mob_demob_amount', '')::numeric, mob_demob_note = NULLIF(btrim(COALESCE(p_order->>'mob_demob_note', '')), ''),
    net_days = COALESCE(NULLIF(p_order->>'net_days', '')::integer, 30),
    payment_terms = 'Net ' || COALESCE(NULLIF(p_order->>'net_days', '')::integer, 30) || ' days from the invoice date',
    timesheet_cadence = COALESCE(NULLIF(p_order->>'timesheet_cadence', ''), 'weekly'),
    terms_text = NULLIF(btrim(COALESCE(p_order->>'terms_text', '')), '')
  WHERE id = v_id;

  DELETE FROM public.agency_task_order_positions WHERE task_order_id = v_id;
  INSERT INTO public.agency_task_order_positions (task_order_id, label, headcount, agency_rate, ot_multiplier, rate_bracket_id, sort)
  SELECT v_id, btrim(x.value->>'label'), (x.value->>'headcount')::integer, (x.value->>'agency_rate')::numeric,
         COALESCE(NULLIF(x.value->>'ot_multiplier', '')::numeric, 1.5),
         (SELECT b.id FROM public.project_rate_brackets b WHERE b.id = NULLIF(x.value->>'rate_bracket_id', '')::uuid AND b.project_id = v_project),
         x.ordinality::integer
    FROM jsonb_array_elements(COALESCE(p_positions, '[]'::jsonb)) WITH ORDINALITY AS x(value, ordinality);

  DELETE FROM public.agency_requirements WHERE task_order_id = v_id;
  INSERT INTO public.agency_requirements (task_order_id, scope, key, label, sort)
  SELECT v_id, x.value->>'scope', x.value->>'key', btrim(x.value->>'label'), x.ordinality::integer
    FROM jsonb_array_elements(COALESCE(p_requirements, '[]'::jsonb)) WITH ORDINALITY AS x(value, ordinality);
  RETURN v_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.agency_invoice_submit(p_task_order uuid, p_week_start date, p_number text, p_total numeric) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; w jsonb; today date; v_id uuid; v_num text; v_net integer;
BEGIN
  IF vid IS NULL OR public.agency_role_for(auth.uid()) <> 'agency_admin' THEN RAISE EXCEPTION 'Only the agency admin can submit invoices' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = t.location_id;
  w := public._agency_week_state(t.id, p_week_start);
  IF EXISTS (SELECT 1 FROM public.agency_invoices WHERE task_order_id = t.id AND week_start = (w->>'week_start')::date AND status <> 'declined') THEN RAISE EXCEPTION 'An invoice for this week was already submitted'; END IF;
  IF NOT (w->>'published')::boolean THEN RAISE EXCEPTION 'Fairfield Response Group has not published this week yet'; END IF;
  IF (w->>'week_end')::date >= today THEN RAISE EXCEPTION 'This week is not over yet'; END IF;
  IF (w->'review'->>'disputed')::int > 0 THEN RAISE EXCEPTION 'A dispute is still open for this week. Undo it, or wait for Fairfield Response Group to answer it.'; END IF;
  IF (w->'review'->>'to_review')::int > 0 THEN RAISE EXCEPTION 'Approve every person''s time for this week first'; END IF;
  IF (w->>'pending_hours')::numeric > 0 THEN RAISE EXCEPTION 'Fairfield Response Group is still approving % hours for this week', w->>'pending_hours'; END IF;
  IF (w->>'total')::numeric <= 0 THEN RAISE EXCEPTION 'There are no approved hours to invoice for this week'; END IF;
  IF p_total IS DISTINCT FROM (w->>'total')::numeric THEN RAISE EXCEPTION 'The approved hours changed. Reload to see the current statement.'; END IF;
  v_net := COALESCE((SELECT NULLIF(x.snapshot->>'net_days', '')::integer FROM public.agency_task_order_versions x WHERE x.task_order_id = t.id AND x.version = t.current_version), t.net_days, 30);
  v_num := 'AINV-' || lpad(nextval('public.agency_invoice_number_seq')::text, 4, '0');
  INSERT INTO public.agency_invoices (task_order_id, vendor_id, week_start, number, agency_number, statement, total, submitted_by, invoice_date, net_days, due_date)
  VALUES (t.id, vid, (w->>'week_start')::date, v_num, NULLIF(left(btrim(COALESCE(p_number, '')), 60), ''), w - '_ids', (w->>'total')::numeric, auth.uid(), today, v_net, today + v_net) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_submitted', 'agency_invoice', v_id, v_num, true,
          jsonb_build_object('vendor_id', vid, 'task_order', t.number, 'week_start', w->>'week_start', 'total', w->>'total'));
  PERFORM public._agency_staff_bell(vid, 'Agency invoice to approve: ' || (SELECT name FROM public.vendors WHERE id = vid),
    v_num || ', ' || t.number || ', week of ' || (w->>'week_start') || ': $' || to_char((w->>'total')::numeric, 'FM999,999,990.00') || '.', 'agency_invoice', v_id);
  RETURN jsonb_build_object('id', v_id, 'number', v_num, 'invoice_date', today, 'due_date', today + v_net);
END $fn$;

CREATE OR REPLACE FUNCTION public.agency_invoice_decide(p_id uuid, p_approve boolean, p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE i public.agency_invoices; t public.agency_task_orders; w jsonb; v_project uuid; v_bill uuid; v_num text; vname text; pos record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Only an admin can approve agency invoices' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM public.agency_invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR i.status <> 'submitted' THEN RAISE EXCEPTION 'This invoice was already decided'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = i.task_order_id;
  IF NOT p_approve THEN
    IF length(btrim(COALESCE(p_note, ''))) < 2 THEN RAISE EXCEPTION 'Add a note for the agency so they know what to fix'; END IF;
    UPDATE public.agency_invoices SET status = 'declined', decided_by = auth.uid(), decided_at = now(), shared_note = left(btrim(p_note), 500) WHERE id = p_id;
    INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
    VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_declined', 'agency_invoice', p_id, t.number, true, jsonb_build_object('vendor_id', i.vendor_id, 'week_start', i.week_start));
    RETURN jsonb_build_object('status', 'declined');
  END IF;
  w := public._agency_week(i.task_order_id, i.week_start);
  IF (w->>'total')::numeric IS DISTINCT FROM i.total THEN
    RAISE EXCEPTION 'The approved hours changed after this invoice was submitted (now $%). Decline it so the agency can submit again.', w->>'total';
  END IF;
  SELECT project_id INTO v_project FROM public.project_locations WHERE id = t.location_id;
  SELECT name INTO vname FROM public.vendors WHERE id = i.vendor_id;
  INSERT INTO public.vendor_bills (vendor_id, vendor_name, bill_date, due_date, status, subtotal, total, remaining_amount, submitted_by_vendor, submitted_at, memo, notes)
  VALUES (i.vendor_id, vname, COALESCE(i.invoice_date, i.submitted_at::date), COALESCE(i.due_date, COALESCE(i.invoice_date, i.submitted_at::date) + COALESCE(i.net_days, 30)), 'open', i.total, i.total, i.total, true, i.submitted_at,
          left(COALESCE(i.number || ' · ', '') || t.number || ' week of ' || i.week_start || COALESCE(' · agency invoice ' || i.agency_number, ''), 200),
          'Created from an approved agency invoice. ' || t.number || ', week of ' || i.week_start || ' to ' || (i.week_start + 6) || '.' || ' Net ' || COALESCE(i.net_days, 30) || ' days from the invoice date.')
  RETURNING id, number INTO v_bill, v_num;
  FOR pos IN
    SELECT l.value->>'position' AS label, max((l.value->>'rate')::numeric) AS rate, max((l.value->>'ot_multiplier')::numeric) AS mult,
           sum((l.value->>'regular_hours')::numeric) AS reg, sum((l.value->>'ot_hours')::numeric) AS ot,
           sum((l.value->>'per_diem')::numeric) AS pd, sum((l.value->>'lodging')::numeric) AS lodg, sum((l.value->>'days_worked')::int) AS days,
           sum((l.value->>'labor')::numeric) AS labor
      FROM jsonb_array_elements(w->'lines') l WHERE (l.value->>'total')::numeric > 0 GROUP BY 1 ORDER BY 1
  LOOP
    -- Labor is one line per position priced so that it adds up to the statement to the cent.
    IF pos.reg > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · regular hours', pos.reg, pos.rate, pos.labor - round(pos.ot * pos.rate * pos.mult, 2)); END IF;
    IF pos.ot > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · overtime hours', pos.ot, round(pos.rate * pos.mult, 4), round(pos.ot * pos.rate * pos.mult, 2)); END IF;
    IF pos.pd > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · per diem (days worked)', pos.days, round(pos.pd / pos.days, 4), pos.pd); END IF;
    IF pos.lodg > 0 THEN INSERT INTO public.vendor_bill_line_items (bill_id, project_id, description, quantity, unit_cost, total)
      VALUES (v_bill, v_project, t.number || ' · ' || pos.label || ' · lodging allowance', pos.days, round(pos.lodg / pos.days, 4), pos.lodg); END IF;
  END LOOP;
  UPDATE public.agency_invoices SET status = 'approved', decided_by = auth.uid(), decided_at = now(), shared_note = NULLIF(left(btrim(COALESCE(p_note, '')), 500), ''), vendor_bill_id = v_bill WHERE id = p_id;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_approved', 'agency_invoice', p_id, t.number, true,
          jsonb_build_object('vendor_id', i.vendor_id, 'week_start', i.week_start, 'total', i.total, 'vendor_bill_id', v_bill, 'vendor_bill_number', v_num));
  RETURN jsonb_build_object('status', 'approved', 'vendor_bill_id', v_bill, 'vendor_bill_number', v_num);
END $fn$;

CREATE OR REPLACE FUNCTION public._agency_invoice_rows(p_vendor uuid, p_staff boolean) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'agency_number', i.agency_number, 'task_order_id', i.task_order_id, 'task_order_number', t.number,
      'project_id', l.project_id, 'project_name', pr.name, 'location_name', l.name, 'week_start', i.week_start, 'week_end', i.week_start + 6, 'status', i.status, 'total', i.total,
      'submitted_at', i.submitted_at, 'invoice_date', COALESCE(i.invoice_date, i.submitted_at::date), 'net_days', COALESCE(i.net_days, 30),
      'due_date', COALESCE(i.due_date, COALESCE(i.invoice_date, i.submitted_at::date) + COALESCE(i.net_days, 30)),
      'overdue', i.status = 'approved' AND i.total - COALESCE(b.paid_amount, 0) > 0 AND COALESCE(i.due_date, COALESCE(i.invoice_date, i.submitted_at::date) + COALESCE(i.net_days, 30)) < current_date, 'decided_at', i.decided_at, 'shared_note', i.shared_note,
      'approved_by', CASE WHEN i.status = 'approved' THEN (SELECT NULLIF(btrim(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')), '') FROM public.profiles p WHERE p.id = i.decided_by) END,
      'paid_amount', CASE WHEN i.status = 'approved' THEN COALESCE(b.paid_amount, 0) ELSE 0 END,
      'balance', CASE WHEN i.status = 'approved' THEN greatest(i.total - COALESCE(b.paid_amount, 0), 0) ELSE 0 END,
      'payments', COALESCE((SELECT jsonb_agg(jsonb_build_object('date', vp.payment_date, 'amount', vp.amount, 'method', vp.payment_method, 'reference', vp.reference_number) ORDER BY vp.payment_date, vp.created_at)
                    FROM public.vendor_bill_payments vp WHERE vp.bill_id = b.id), '[]'::jsonb),
      'statement', i.statement)
      || CASE WHEN p_staff THEN jsonb_build_object('vendor_bill_id', b.id, 'vendor_bill_number', b.number, 'approval_email_at', i.approval_email_at,
           'current_total', CASE WHEN i.status = 'submitted' THEN (public._agency_week(i.task_order_id, i.week_start)->>'total')::numeric END) ELSE '{}'::jsonb END
      ORDER BY i.week_start DESC, i.submitted_at DESC), '[]'::jsonb)
    FROM public.agency_invoices i JOIN public.agency_task_orders t ON t.id = i.task_order_id JOIN public.project_locations l ON l.id = t.location_id
    LEFT JOIN public.projects pr ON pr.id = l.project_id LEFT JOIN public.vendor_bills b ON b.id = i.vendor_bill_id AND b.deleted_at IS NULL
   WHERE i.vendor_id = p_vendor;
$fn$;

CREATE OR REPLACE FUNCTION public.agency_hours_portal(p_task_order uuid, p_week_start date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; w jsonb; today date;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = t.location_id;
  w := public._agency_week_state(t.id, p_week_start) - '_ids';
  -- Until FF publishes the week there is no statement to review.
  IF NOT (w->>'published')::boolean THEN
    w := w || jsonb_build_object('lines', '[]'::jsonb, 'hours', 0, 'pending_hours', 0, 'total', 0, 'review', jsonb_build_object('to_review', 0, 'approved', 0, 'disputed', 0, 'resolved', 0));
  END IF;
  RETURN w || jsonb_build_object(
    'week_over', (w->>'week_end')::date < today,
    'can_invoice', public.agency_role_for(auth.uid()) = 'agency_admin',
    'people', COALESCE((SELECT jsonb_agg(jsonb_build_object('personnel_id', x.personnel_id, 'name', btrim(p.first_name || ' ' || p.last_name), 'position', x.position_label,
        'roster', public._agency_roster_state(t.location_id, x.personnel_id),
        'checkin', (SELECT c.status FROM public.assignment_checkins c WHERE c.location_id = t.location_id AND c.personnel_id = x.personnel_id ORDER BY c.created_at DESC LIMIT 1),
        'arrived_today', EXISTS (SELECT 1 FROM public.assignment_arrivals a WHERE a.location_id = t.location_id AND a.personnel_id = x.personnel_id AND a.work_date = today AND a.arrived_at IS NOT NULL),
        'hours_today', (SELECT COALESCE(sum(e.hours), 0) FROM public.time_entries e WHERE e.personnel_id = x.personnel_id AND e.location_id = t.location_id AND e.entry_date = today AND e.voided_at IS NULL))
        ORDER BY p.last_name, p.first_name)
      FROM public.agency_proposals x JOIN public.personnel p ON p.id = x.personnel_id WHERE x.task_order_id = t.id AND x.status = 'approved'), '[]'::jsonb),
    'invoice', (SELECT jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status, 'total', i.total, 'agency_number', i.agency_number, 'invoice_date', i.invoice_date, 'due_date', i.due_date, 'submitted_at', i.submitted_at, 'decided_at', i.decided_at,
        'shared_note', i.shared_note, 'paid', (SELECT b.status = 'paid' FROM public.vendor_bills b WHERE b.id = i.vendor_bill_id))
      FROM public.agency_invoices i WHERE i.task_order_id = t.id AND i.week_start = (w->>'week_start')::date ORDER BY (i.status <> 'declined') DESC, i.submitted_at DESC LIMIT 1));
END $fn$;
