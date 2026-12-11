CREATE SEQUENCE public.agency_invoice_number_seq;
REVOKE ALL ON SEQUENCE public.agency_invoice_number_seq FROM PUBLIC, anon, authenticated;
ALTER TABLE public.agency_invoices ADD COLUMN number text, ADD COLUMN approval_email_at timestamptz;
CREATE UNIQUE INDEX agency_invoices_number ON public.agency_invoices (number) WHERE number IS NOT NULL;

CREATE TABLE public.agency_week_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  week_start date NOT NULL,
  published_by uuid, published_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_order_id, week_start)
);
CREATE INDEX agency_week_publications_vendor ON public.agency_week_publications (vendor_id, week_start DESC);
GRANT SELECT ON public.agency_week_publications TO authenticated;
GRANT ALL ON public.agency_week_publications TO service_role;
ALTER TABLE public.agency_week_publications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office finance reads published agency weeks" ON public.agency_week_publications FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')) OR (SELECT public.has_role((SELECT auth.uid()), 'accounting')));
CREATE POLICY agency_portal_no_direct_access ON public.agency_week_publications AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

CREATE TABLE public.agency_week_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  week_start date NOT NULL,
  personnel_id uuid NOT NULL REFERENCES public.personnel(id),
  status text NOT NULL CHECK (status IN ('approved', 'disputed', 'resolved')),
  hours numeric NOT NULL DEFAULT 0,
  note text, decided_by uuid, decided_at timestamptz NOT NULL DEFAULT now(),
  resolution_note text, resolved_by uuid, resolved_at timestamptz,
  UNIQUE (task_order_id, week_start, personnel_id)
);
CREATE INDEX agency_week_reviews_vendor ON public.agency_week_reviews (vendor_id, status);
CREATE INDEX agency_week_reviews_person ON public.agency_week_reviews (personnel_id);
GRANT SELECT ON public.agency_week_reviews TO authenticated;
GRANT ALL ON public.agency_week_reviews TO service_role;
ALTER TABLE public.agency_week_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office finance reads agency time reviews" ON public.agency_week_reviews FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')) OR (SELECT public.has_role((SELECT auth.uid()), 'accounting')));
CREATE POLICY agency_portal_no_direct_access ON public.agency_week_reviews AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

CREATE FUNCTION public._agency_week_audit(p_action text, p_task_order uuid, p_meta jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $fn$
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), p_action, 'agency_task_order', p_task_order,
          (SELECT number FROM public.agency_task_orders WHERE id = p_task_order), true, p_meta);
$fn$;

-- The week statement plus where its review stands. One rule for the agency view, the FF view and invoice submit:
-- a line needs the agency while it is to_review / changed, and blocks while disputed; approved and resolved never block.
CREATE FUNCTION public._agency_week_state(p_task_order uuid, p_week_start date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE w jsonb := public._agency_week(p_task_order, p_week_start); ws date; pub public.agency_week_publications; l jsonb; r public.agency_week_reviews; st text;
  lines jsonb := '[]'::jsonb; n_open int := 0; n_disp int := 0; n_ok int := 0; n_res int := 0;
BEGIN
  IF w IS NULL THEN RETURN NULL; END IF;
  ws := (w->>'week_start')::date;
  SELECT * INTO pub FROM public.agency_week_publications WHERE task_order_id = p_task_order AND week_start = ws;
  FOR l IN SELECT value FROM jsonb_array_elements(w->'lines') LOOP
    SELECT * INTO r FROM public.agency_week_reviews WHERE task_order_id = p_task_order AND week_start = ws AND personnel_id = (l->>'personnel_id')::uuid;
    st := CASE WHEN (l->>'hours')::numeric <= 0 THEN 'none'
               WHEN r.id IS NULL THEN 'to_review'
               WHEN r.status = 'approved' AND r.hours IS DISTINCT FROM (l->>'hours')::numeric THEN 'changed'
               ELSE r.status END;
    IF st IN ('to_review', 'changed') THEN n_open := n_open + 1; ELSIF st = 'disputed' THEN n_disp := n_disp + 1;
    ELSIF st = 'approved' THEN n_ok := n_ok + 1; ELSIF st = 'resolved' THEN n_res := n_res + 1; END IF;
    lines := lines || jsonb_build_array(l || jsonb_build_object('review', jsonb_build_object('state', st, 'note', r.note, 'resolution_note', r.resolution_note,
      'decided_at', r.decided_at, 'resolved_at', r.resolved_at, 'reviewed_hours', r.hours)));
  END LOOP;
  RETURN w || jsonb_build_object('lines', lines, 'published', pub.id IS NOT NULL, 'published_at', pub.published_at,
    'review', jsonb_build_object('to_review', n_open, 'approved', n_ok, 'disputed', n_disp, 'resolved', n_res),
    'ready', pub.id IS NOT NULL AND n_open = 0 AND n_disp = 0 AND (n_ok + n_res) > 0);
END $fn$;

-- FF publishes (or takes back) a finished week for the agency to review.
CREATE FUNCTION public.agency_week_publish(p_task_order uuid, p_week_start date, p_publish boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE t public.agency_task_orders; ws date := date_trunc('week', p_week_start::timestamp)::date; today date; w jsonb;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND current_version > 0 AND status <> 'cancelled' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Issue the task order first'; END IF;
  IF p_publish THEN
    SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = t.location_id;
    IF ws + 6 >= today THEN RAISE EXCEPTION 'This week is not over yet'; END IF;
    w := public._agency_week(t.id, ws);
    IF (w->>'hours')::numeric <= 0 THEN RAISE EXCEPTION 'There are no approved hours to publish for this week'; END IF;
    INSERT INTO public.agency_week_publications (task_order_id, vendor_id, week_start, published_by) VALUES (t.id, t.vendor_id, ws, auth.uid())
      ON CONFLICT (task_order_id, week_start) DO NOTHING;
    PERFORM public._agency_week_audit('agency_week_published', t.id, jsonb_build_object('vendor_id', t.vendor_id, 'week_start', ws, 'hours', w->'hours', 'total', w->'total'));
    RETURN jsonb_build_object('published', true, 'pending_hours', w->'pending_hours');
  END IF;
  IF EXISTS (SELECT 1 FROM public.agency_invoices WHERE task_order_id = t.id AND week_start = ws AND status <> 'declined') THEN RAISE EXCEPTION 'This week was already invoiced'; END IF;
  DELETE FROM public.agency_week_publications WHERE task_order_id = t.id AND week_start = ws;
  PERFORM public._agency_week_audit('agency_week_unpublished', t.id, jsonb_build_object('vendor_id', t.vendor_id, 'week_start', ws));
  RETURN jsonb_build_object('published', false);
END $fn$;

-- Agency: approve one person or everyone left, dispute one person with a note, or undo a dispute. Always possible until the week is invoiced.
CREATE FUNCTION public.agency_week_review(p_task_order uuid, p_week_start date, p_personnel uuid, p_action text, p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; s jsonb; ws date; l jsonb; st text; pid uuid; n int := 0;
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  IF p_action NOT IN ('approve', 'dispute', 'undo') THEN RAISE EXCEPTION 'Unknown action'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid AND current_version > 0 AND status <> 'cancelled' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  s := public._agency_week_state(t.id, p_week_start); ws := (s->>'week_start')::date;
  IF NOT (s->>'published')::boolean THEN RAISE EXCEPTION 'Fairfield Response Group has not published this week yet'; END IF;
  IF EXISTS (SELECT 1 FROM public.agency_invoices WHERE task_order_id = t.id AND week_start = ws AND status <> 'declined') THEN RAISE EXCEPTION 'This week was already invoiced'; END IF;
  IF p_action <> 'approve' AND p_personnel IS NULL THEN RAISE EXCEPTION 'Choose a person'; END IF;
  IF p_action = 'dispute' AND length(COALESCE(v_note, '')) < 2 THEN RAISE EXCEPTION 'Add a note saying what is wrong'; END IF;
  FOR l IN SELECT value FROM jsonb_array_elements(s->'lines') LOOP
    pid := (l->>'personnel_id')::uuid; st := l->'review'->>'state';
    CONTINUE WHEN p_personnel IS NOT NULL AND pid <> p_personnel;
    CONTINUE WHEN st = 'none';
    IF p_action = 'approve' THEN
      CONTINUE WHEN p_personnel IS NULL AND st IN ('disputed', 'approved');
      INSERT INTO public.agency_week_reviews (task_order_id, vendor_id, week_start, personnel_id, status, hours, decided_by)
      VALUES (t.id, vid, ws, pid, 'approved', (l->>'hours')::numeric, auth.uid())
      ON CONFLICT (task_order_id, week_start, personnel_id) DO UPDATE SET status = 'approved', hours = EXCLUDED.hours, decided_by = EXCLUDED.decided_by, decided_at = now();
    ELSIF p_action = 'dispute' THEN
      INSERT INTO public.agency_week_reviews (task_order_id, vendor_id, week_start, personnel_id, status, hours, note, decided_by)
      VALUES (t.id, vid, ws, pid, 'disputed', (l->>'hours')::numeric, v_note, auth.uid())
      ON CONFLICT (task_order_id, week_start, personnel_id) DO UPDATE SET status = 'disputed', hours = EXCLUDED.hours, note = EXCLUDED.note, decided_by = EXCLUDED.decided_by, decided_at = now(),
        resolution_note = NULL, resolved_by = NULL, resolved_at = NULL;
      PERFORM public._agency_staff_bell(vid, 'Agency disputed time: ' || (SELECT name FROM public.vendors WHERE id = vid),
        (l->>'name') || ', ' || t.number || ', week of ' || ws || ': ' || v_note, 'agency_time_dispute', t.id);
    ELSE
      IF st NOT IN ('disputed', 'resolved') THEN RAISE EXCEPTION 'There is no dispute to undo'; END IF;
      DELETE FROM public.agency_week_reviews WHERE task_order_id = t.id AND week_start = ws AND personnel_id = pid;
    END IF;
    n := n + 1;
    PERFORM public._agency_week_audit('agency_time_' || p_action, t.id, jsonb_build_object('vendor_id', vid, 'week_start', ws, 'personnel_id', pid, 'hours', l->'hours', 'note', v_note));
  END LOOP;
  IF n = 0 AND p_personnel IS NOT NULL THEN RAISE EXCEPTION 'This person has no hours in this week'; END IF;
  RETURN jsonb_build_object('changed', n);
END $fn$;

-- FF answers a dispute after correcting (or confirming) the time. The agency can then approve, dispute again or simply invoice.
CREATE FUNCTION public.agency_week_resolve(p_task_order uuid, p_week_start date, p_personnel uuid, p_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE t public.agency_task_orders; ws date := date_trunc('week', p_week_start::timestamp)::date; v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  IF length(COALESCE(v_note, '')) < 2 THEN RAISE EXCEPTION 'Add a note for the agency saying what was done'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order;
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  UPDATE public.agency_week_reviews SET status = 'resolved', resolution_note = v_note, resolved_by = auth.uid(), resolved_at = now()
   WHERE task_order_id = t.id AND week_start = ws AND personnel_id = p_personnel AND status = 'disputed';
  IF NOT FOUND THEN RAISE EXCEPTION 'This dispute is no longer open'; END IF;
  PERFORM public._agency_week_audit('agency_time_dispute_resolved', t.id, jsonb_build_object('vendor_id', t.vendor_id, 'week_start', ws, 'personnel_id', p_personnel, 'note', v_note));
  RETURN jsonb_build_object('status', 'resolved');
END $fn$;

CREATE OR REPLACE FUNCTION public.agency_week_staff(p_task_order uuid, p_week_start date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'accounting')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  RETURN public._agency_week_state(p_task_order, p_week_start) - '_ids'
    || jsonb_build_object('invoice', (SELECT jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status) FROM public.agency_invoices i
        WHERE i.task_order_id = p_task_order AND i.week_start = date_trunc('week', p_week_start::timestamp)::date AND i.status <> 'declined' LIMIT 1));
END $fn$;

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
    'invoice', (SELECT jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status, 'total', i.total, 'agency_number', i.agency_number, 'submitted_at', i.submitted_at, 'decided_at', i.decided_at,
        'shared_note', i.shared_note, 'paid', (SELECT b.status = 'paid' FROM public.vendor_bills b WHERE b.id = i.vendor_bill_id))
      FROM public.agency_invoices i WHERE i.task_order_id = t.id AND i.week_start = (w->>'week_start')::date ORDER BY (i.status <> 'declined') DESC, i.submitted_at DESC LIMIT 1));
END $fn$;

CREATE OR REPLACE FUNCTION public.agency_invoice_submit(p_task_order uuid, p_week_start date, p_number text, p_total numeric) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; w jsonb; today date; v_id uuid; v_num text;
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
  v_num := 'AINV-' || lpad(nextval('public.agency_invoice_number_seq')::text, 4, '0');
  INSERT INTO public.agency_invoices (task_order_id, vendor_id, week_start, number, agency_number, statement, total, submitted_by)
  VALUES (t.id, vid, (w->>'week_start')::date, v_num, NULLIF(left(btrim(COALESCE(p_number, '')), 60), ''), w - '_ids', (w->>'total')::numeric, auth.uid()) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_submitted', 'agency_invoice', v_id, v_num, true,
          jsonb_build_object('vendor_id', vid, 'task_order', t.number, 'week_start', w->>'week_start', 'total', w->>'total'));
  PERFORM public._agency_staff_bell(vid, 'Agency invoice to approve: ' || (SELECT name FROM public.vendors WHERE id = vid),
    v_num || ', ' || t.number || ', week of ' || (w->>'week_start') || ': $' || to_char((w->>'total')::numeric, 'FM999,999,990.00') || '.', 'agency_invoice', v_id);
  RETURN jsonb_build_object('id', v_id, 'number', v_num);
END $fn$;

-- Tracker rows. p_staff adds what only FF may see (vendor bill, re-check of the total, email stamp).
CREATE FUNCTION public._agency_invoice_rows(p_vendor uuid, p_staff boolean) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'agency_number', i.agency_number, 'task_order_id', i.task_order_id, 'task_order_number', t.number,
      'project_id', l.project_id, 'project_name', pr.name, 'location_name', l.name, 'week_start', i.week_start, 'week_end', i.week_start + 6, 'status', i.status, 'total', i.total,
      'submitted_at', i.submitted_at, 'decided_at', i.decided_at, 'shared_note', i.shared_note,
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

-- Published weeks and where each stands (latest 40).
CREATE FUNCTION public._agency_week_rows(p_vendor uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('task_order_id', t.id, 'task_order_number', t.number, 'title', t.title, 'location_name', l.name, 'project_id', l.project_id, 'project_name', pr.name,
      'week_start', p.week_start, 'week_end', p.week_start + 6, 'published_at', p.published_at, 'hours', z.s->'hours', 'total', z.s->'total', 'pending_hours', z.s->'pending_hours',
      'review', z.s->'review', 'ready', z.s->'ready',
      'invoice', (SELECT jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status) FROM public.agency_invoices i
                   WHERE i.task_order_id = t.id AND i.week_start = p.week_start ORDER BY (i.status <> 'declined') DESC, i.submitted_at DESC LIMIT 1))
      ORDER BY p.week_start DESC, t.number), '[]'::jsonb)
    FROM (SELECT * FROM public.agency_week_publications WHERE vendor_id = p_vendor ORDER BY week_start DESC LIMIT 40) p
    JOIN public.agency_task_orders t ON t.id = p.task_order_id JOIN public.project_locations l ON l.id = t.location_id LEFT JOIN public.projects pr ON pr.id = l.project_id
    CROSS JOIN LATERAL (SELECT public._agency_week_state(t.id, p.week_start) AS s) z;
$fn$;

CREATE FUNCTION public.agency_invoice_tracker_portal() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('invoices', public._agency_invoice_rows(vid, false), 'weeks', public._agency_week_rows(vid), 'can_invoice', public.agency_role_for(auth.uid()) = 'agency_admin');
END $fn$;

CREATE FUNCTION public.agency_invoice_tracker_staff(p_vendor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'accounting')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('invoices', public._agency_invoice_rows(p_vendor, true), 'weeks', public._agency_week_rows(p_vendor));
END $fn$;

-- FF records a full or partial payment against the vendor bill of an approved agency invoice. Nothing is paid by the system.
CREATE FUNCTION public.agency_invoice_payment(p_invoice uuid, p_date date, p_amount numeric, p_reference text, p_method text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE i public.agency_invoices; b public.vendor_bills; v_ref text := NULLIF(left(btrim(COALESCE(p_reference, '')), 80), ''); v_method text := COALESCE(NULLIF(left(btrim(COALESCE(p_method, '')), 40), ''), 'Check');
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'accounting')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM public.agency_invoices WHERE id = p_invoice FOR UPDATE;
  IF NOT FOUND OR i.status <> 'approved' OR i.vendor_bill_id IS NULL THEN RAISE EXCEPTION 'Only an approved invoice can take a payment'; END IF;
  SELECT * INTO b FROM public.vendor_bills WHERE id = i.vendor_bill_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The vendor bill for this invoice was removed'; END IF;
  IF p_date IS NULL OR p_date > current_date + 1 THEN RAISE EXCEPTION 'Enter the payment date (not in the future)'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Enter an amount above zero'; END IF;
  IF round(p_amount, 2) > round(b.total - b.paid_amount, 2) THEN RAISE EXCEPTION 'That is more than the balance of $%', to_char(b.total - b.paid_amount, 'FM999,999,990.00'); END IF;
  INSERT INTO public.vendor_bill_payments (bill_id, payment_date, amount, payment_method, reference_number, notes)
  VALUES (b.id, p_date, round(p_amount, 2), v_method, v_ref, 'Recorded from the agency invoice tracker (' || COALESCE(i.number, '') || ')');
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_invoice_payment_recorded', 'agency_invoice', i.id, i.number, true,
          jsonb_build_object('vendor_id', i.vendor_id, 'vendor_bill_id', b.id, 'amount', round(p_amount, 2), 'date', p_date, 'reference', v_ref));
  RETURN jsonb_build_object('paid_amount', b.paid_amount + round(p_amount, 2), 'balance', b.total - b.paid_amount - round(p_amount, 2));
END $fn$;

REVOKE ALL ON FUNCTION public._agency_week_audit(text, uuid, jsonb), public._agency_week_state(uuid, date), public.agency_week_publish(uuid, date, boolean),
  public.agency_week_review(uuid, date, uuid, text, text), public.agency_week_resolve(uuid, date, uuid, text), public._agency_invoice_rows(uuid, boolean), public._agency_week_rows(uuid),
  public.agency_invoice_tracker_portal(), public.agency_invoice_tracker_staff(uuid), public.agency_invoice_payment(uuid, date, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._agency_week_audit(text, uuid, jsonb), public._agency_week_state(uuid, date), public._agency_invoice_rows(uuid, boolean), public._agency_week_rows(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_week_publish(uuid, date, boolean), public.agency_week_review(uuid, date, uuid, text, text), public.agency_week_resolve(uuid, date, uuid, text),
  public.agency_invoice_tracker_portal(), public.agency_invoice_tracker_staff(uuid), public.agency_invoice_payment(uuid, date, numeric, text, text) TO authenticated, service_role;

-- Settings -> Emails may save the new "Agency invoice approved" wording.
CREATE OR REPLACE FUNCTION public.email_templates_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE
  v_required text;
  v_uid uuid := auth.uid();
BEGIN
  IF NEW.template_key NOT IN ('onboarding_link','onboarding_resend','onboarding_complete','verification_code','application_edit','workforce_invite','portal_invitation',
                              'booked','checkin_open','checkin_last_call','unassigned_notice','leave_by','agency_invoice_approved') THEN
    RAISE EXCEPTION 'Unknown email template %', NEW.template_key;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.template_key <> OLD.template_key THEN
    RAISE EXCEPTION 'The email a wording belongs to cannot be changed';
  END IF;
  IF btrim(NEW.subject_en) = '' OR btrim(NEW.subject_es) = '' OR btrim(NEW.body_en) = '' OR btrim(NEW.body_es) = '' THEN
    RAISE EXCEPTION 'Subject and message are required in English and Spanish';
  END IF;
  IF length(NEW.subject_en) > 200 OR length(NEW.subject_es) > 200 OR length(NEW.preheader_en) > 200 OR length(NEW.preheader_es) > 200
     OR length(NEW.body_en) > 6000 OR length(NEW.body_es) > 6000 THEN
    RAISE EXCEPTION 'Email wording is too long';
  END IF;
  v_required := CASE NEW.template_key
    WHEN 'verification_code' THEN '{code}'
    WHEN 'onboarding_complete' THEN NULL
    ELSE '{link}' END;
  IF v_required IS NOT NULL AND (position(v_required IN NEW.body_en) = 0 OR position(v_required IN NEW.body_es) = 0) THEN
    RAISE EXCEPTION 'The message must keep % in English and Spanish', v_required;
  END IF;
  NEW.updated_at := now();
  IF v_uid IS NOT NULL THEN
    NEW.updated_by := v_uid;
    NEW.updated_by_name := (SELECT NULLIF(btrim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), '') FROM public.profiles p WHERE p.id = v_uid);
  END IF;
  RETURN NEW;
END;
$function$;