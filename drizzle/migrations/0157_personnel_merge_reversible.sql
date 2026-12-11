ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS alt_phone text,
  ADD COLUMN IF NOT EXISTS alt_email text,
  ADD COLUMN IF NOT EXISTS contact_confirm_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS contact_confirmed_at timestamptz;
GRANT SELECT (alt_phone, alt_email, contact_confirm_requested_at, contact_confirmed_at) ON public.personnel TO authenticated;

CREATE TABLE IF NOT EXISTS public.personnel_merges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  primary_id uuid NOT NULL REFERENCES public.personnel(id),
  secondary_id uuid NOT NULL REFERENCES public.personnel(id),
  merged_by uuid,
  merged_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  undone_at timestamptz,
  undone_by uuid,
  undo_note jsonb
);
CREATE INDEX IF NOT EXISTS personnel_merges_primary_idx ON public.personnel_merges (primary_id);
CREATE INDEX IF NOT EXISTS personnel_merges_secondary_idx ON public.personnel_merges (secondary_id);
ALTER TABLE public.personnel_merges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personnel_merges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.personnel_merges TO authenticated;
CREATE POLICY "Admins and managers read merge history" ON public.personnel_merges FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)));

CREATE OR REPLACE FUNCTION public._personnel_merge_targets()
RETURNS TABLE (ord integer, tbl text, col text, cond text) LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  VALUES
    (1, 'visit_personnel', 'personnel_id', NULL), (2, 'time_entries', 'personnel_id', NULL),
    (3, 'location_assignments', 'personnel_id', NULL), (4, 'personnel_project_assignments', 'personnel_id', NULL),
    (5, 'location_attendance', 'personnel_id', NULL), (6, 'location_day_resolutions', 'personnel_id', NULL),
    (7, 'assignment_confirmations', 'personnel_id', NULL), (8, 'assignment_checkins', 'personnel_id', NULL), (9, 'assignment_arrivals', 'personnel_id', NULL),
    (10, 'shift_extensions', 'personnel_id', NULL), (11, 'variance_resolutions', 'personnel_id', NULL),
    (12, 'timesheet_presence_signatures', 'personnel_id', NULL), (13, 'timesheet_signature_requests', 'personnel_id', NULL),
    (14, 'site_checkin_tokens', 'personnel_id', NULL), (15, 'clock_alerts', 'personnel_id', NULL),
    (20, 'document_signatures', 'personnel_id', NULL), (21, 'personnel_documents', 'personnel_id', NULL), (22, 'personnel_certifications', 'personnel_id', NULL),
    (23, 'personnel_languages', 'personnel_id', NULL), (24, 'personnel_capabilities', 'personnel_id', NULL), (25, 'emergency_contacts', 'personnel_id', NULL),
    (26, 'personnel_badges', 'personnel_id', NULL), (27, 'personnel_w9_forms', 'personnel_id', NULL), (28, 'personnel_onboarding_tokens', 'personnel_id', NULL),
    (29, 'onboarding_email_deliveries', 'personnel_id', NULL), (30, 'personnel_invitations', 'personnel_id', NULL), (31, 'invitations', 'personnel_id', NULL),
    (32, 'personnel_registrations', 'personnel_id', NULL),
    (40, 'worker_messages', 'personnel_id', NULL), (41, 'personnel_notifications', 'personnel_id', NULL), (42, 'personnel_notification_preferences', 'personnel_id', NULL),
    (43, 'messages', 'recipient_id', 'recipient_type = ''personnel'''), (44, 'conversation_participants', 'participant_id', 'participant_type = ''personnel'''),
    (50, 'personnel_payments', 'personnel_id', NULL), (51, 'personnel_expenses', 'personnel_id', NULL), (52, 'reimbursements', 'personnel_id', NULL),
    (53, 'project_labor_expenses', 'personnel_id', NULL), (54, 'project_personnel_rate_history', 'personnel_id', NULL), (55, 'personnel_schedules', 'personnel_id', NULL),
    (56, 'personnel_hotel_assignments', 'personnel_id', NULL), (57, 'personnel_assignment_ratings', 'personnel_id', NULL), (58, 'personnel_engagement_notes', 'personnel_id', NULL),
    (59, 'personnel_status_log', 'personnel_id', NULL), (60, 'travel_trips', 'personnel_id', NULL), (61, 'crew_members', 'personnel_id', NULL),
    (62, 'crews', 'supervisor_personnel_id', NULL), (63, 'asset_assignments', 'assigned_to_personnel_id', NULL), (64, 'asset_custody_history', 'personnel_id', NULL),
    (65, 'applications', 'referrer_personnel_id', NULL), (66, 'project_join_requests', 'matched_personnel_id', NULL), (67, 'project_rooms', 'assigned_contractor_id', NULL),
    (68, 'projects', 'our_field_superintendent_id', NULL), (69, 'roof_inspections', 'inspector_id', NULL), (70, 'location_to_allocations', 'personnel_id', NULL),
    (71, 'candidate_invite_links', 'personnel_id', NULL), (72, 'candidate_invite_log', 'personnel_id', NULL)
$$;
REVOKE ALL ON FUNCTION public._personnel_merge_targets() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._personnel_merge_card(p public.personnel)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object('id', p.id, 'personnel_number', p.personnel_number, 'first_name', p.first_name, 'last_name', p.last_name, 'phone', p.phone, 'email', p.email,
    'alt_phone', p.alt_phone, 'alt_email', p.alt_email, 'status', p.status, 'vendor_id', p.vendor_id, 'linked_vendor_id', p.linked_vendor_id, 'employer_customer_id', p.employer_customer_id,
    'applicant_id', p.applicant_id, 'user_id', p.user_id, 'onboarding_status', p.onboarding_status, 'onboarding_completed_at', p.onboarding_completed_at,
    'phone_verified_at', p.phone_verified_at, 'phone_verified_source', p.phone_verified_source, 'email_verified_at', p.email_verified_at, 'email_verified_source', p.email_verified_source,
    'merged_into_id', p.merged_into_id, 'merged_at', p.merged_at, 'merged_by', p.merged_by,
    'contact_confirm_requested_at', p.contact_confirm_requested_at, 'contact_confirmed_at', p.contact_confirmed_at)
$$;
REVOKE ALL ON FUNCTION public._personnel_merge_card(public.personnel) FROM PUBLIC, anon, authenticated;

-- Stays of the second record that overlap a stay of the kept record, and hours-only days both records have.
CREATE OR REPLACE FUNCTION public._personnel_merge_overlaps(p_primary uuid, p_secondary uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  WITH st AS (
    SELECT s.id AS secondary_stay, p.id AS primary_stay,
           COALESCE(s.checked_in_at, s.actual_in_at) AS s_in, COALESCE(s.checked_out_at, s.actual_out_at) AS s_out,
           COALESCE(p.checked_in_at, p.actual_in_at) AS p_in, COALESCE(p.checked_out_at, p.actual_out_at) AS p_out
      FROM public.visit_personnel s JOIN public.visit_personnel p ON p.personnel_id = p_primary
     WHERE s.personnel_id = p_secondary
       AND COALESCE(s.checked_in_at, s.actual_in_at) IS NOT NULL AND COALESCE(p.checked_in_at, p.actual_in_at) IS NOT NULL
       AND COALESCE(s.checked_in_at, s.actual_in_at) < COALESCE(p.checked_out_at, p.actual_out_at, 'infinity'::timestamptz)
       AND COALESCE(p.checked_in_at, p.actual_in_at) < COALESCE(s.checked_out_at, s.actual_out_at, 'infinity'::timestamptz)),
  hrs AS (
    SELECT s.id AS secondary_entry, p.id AS primary_entry, s.entry_date, s.project_id, s.hours AS s_hours, p.hours AS p_hours
      FROM public.time_entries s JOIN public.time_entries p ON p.personnel_id = p_primary AND p.project_id = s.project_id AND p.entry_date = s.entry_date
     WHERE s.personnel_id = p_secondary AND s.visit_personnel_id IS NULL AND p.visit_personnel_id IS NULL)
  SELECT jsonb_build_object(
    'stays', COALESCE((SELECT jsonb_agg(jsonb_build_object('secondary_stay', secondary_stay, 'primary_stay', primary_stay, 'secondary_in', s_in, 'secondary_out', s_out, 'primary_in', p_in, 'primary_out', p_out) ORDER BY s_in) FROM st), '[]'::jsonb),
    'hours_only', COALESCE((SELECT jsonb_agg(jsonb_build_object('secondary_entry', secondary_entry, 'primary_entry', primary_entry, 'entry_date', entry_date, 'project_id', project_id, 'secondary_hours', s_hours, 'primary_hours', p_hours) ORDER BY entry_date) FROM hrs), '[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public._personnel_merge_overlaps(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._personnel_merge_may(p_admin_only boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NOT NULL
              THEN public.has_role(auth.uid(), 'admin'::public.app_role) OR (NOT p_admin_only AND public.has_role(auth.uid(), 'manager'::public.app_role))
              ELSE COALESCE(auth.role(), '') = 'service_role' OR pg_has_role(session_user, 'postgres', 'MEMBER') END
$$;
REVOKE ALL ON FUNCTION public._personnel_merge_may(boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.personnel_merge_preview(p_a uuid, p_b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.personnel; b public.personnel; v_primary uuid; v_secondary uuid; v_why text; v_counts jsonb := '{}'::jsonb; t record; n bigint;
  a_done boolean; b_done boolean; a_last timestamptz; b_last timestamptz;
BEGIN
  IF NOT public._personnel_merge_may(false) THEN RAISE EXCEPTION 'Only an admin or manager can preview a merge' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM public.personnel WHERE id = p_a; SELECT * INTO b FROM public.personnel WHERE id = p_b;
  IF a.id IS NULL OR b.id IS NULL OR p_a = p_b THEN RAISE EXCEPTION 'Two different people are needed'; END IF;
  a_done := a.onboarding_completed_at IS NOT NULL OR a.onboarding_status = 'completed';
  b_done := b.onboarding_completed_at IS NOT NULL OR b.onboarding_status = 'completed';
  SELECT GREATEST((SELECT max(entry_date)::timestamptz FROM public.time_entries WHERE personnel_id = p_a), (SELECT max(assigned_at) FROM public.location_assignments WHERE personnel_id = p_a AND status IN ('active', 'pending'))) INTO a_last;
  SELECT GREATEST((SELECT max(entry_date)::timestamptz FROM public.time_entries WHERE personnel_id = p_b), (SELECT max(assigned_at) FROM public.location_assignments WHERE personnel_id = p_b AND status IN ('active', 'pending'))) INTO b_last;
  IF a_done AND NOT b_done THEN v_primary := p_a; v_why := 'completed onboarding';
  ELSIF b_done AND NOT a_done THEN v_primary := p_b; v_why := 'completed onboarding';
  ELSIF COALESCE(a_last, a.updated_at) >= COALESCE(b_last, b.updated_at) THEN v_primary := p_a; v_why := CASE WHEN a_done THEN 'both completed onboarding; most recently active' ELSE 'most recently active' END;
  ELSE v_primary := p_b; v_why := CASE WHEN a_done THEN 'both completed onboarding; most recently active' ELSE 'most recently active' END; END IF;
  v_secondary := CASE WHEN v_primary = p_a THEN p_b ELSE p_a END;
  FOR t IN SELECT * FROM public._personnel_merge_targets() ORDER BY ord LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1 %s', t.tbl, t.col, CASE WHEN t.cond IS NULL THEN '' ELSE 'AND ' || t.cond END) INTO n USING v_secondary;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object(t.tbl || '.' || t.col, n); END IF;
  END LOOP;
  RETURN jsonb_build_object('suggested_primary', v_primary, 'secondary', v_secondary, 'why', v_why,
    'already_merged', (a.merged_into_id IS NOT NULL OR b.merged_into_id IS NOT NULL),
    'primary', public._personnel_merge_card(CASE WHEN v_primary = p_a THEN a ELSE b END), 'secondary_card', public._personnel_merge_card(CASE WHEN v_primary = p_a THEN b ELSE a END),
    'would_move', v_counts, 'overlaps', public._personnel_merge_overlaps(v_primary, v_secondary));
END $$;
REVOKE ALL ON FUNCTION public.personnel_merge_preview(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_merge_preview(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.personnel_merge_execute(p_primary uuid, p_secondary uuid, p_reason text, p_first_name text DEFAULT NULL, p_last_name text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pr public.personnel; se public.personnel; v_actor uuid := COALESCE(auth.uid(), p_actor); t record; r record;
  v_owned jsonb := '{}'::jsonb; v_left jsonb := '{}'::jsonb; ids uuid[]; bad jsonb; all_ids uuid[];
  v_over jsonb; v_over_stays uuid[]; v_over_entries uuid[];
  d_pr text; d_se text; v_phone text; v_alt_phone text; v_email text; v_alt_email text; v_use_sec_phone boolean; v_use_sec_email boolean;
  v_notes jsonb := '[]'::jsonb; v_merge_id uuid; v_before jsonb; v_sec_before jsonb; v_after jsonb; v_email_actor text;
BEGIN
  IF NOT public._personnel_merge_may(true) THEN RAISE EXCEPTION 'Only an admin can merge people' USING ERRCODE = '42501'; END IF;
  IF p_primary = p_secondary THEN RAISE EXCEPTION 'Two different people are needed'; END IF;
  IF COALESCE(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  SELECT * INTO pr FROM public.personnel WHERE id = p_primary FOR UPDATE;
  SELECT * INTO se FROM public.personnel WHERE id = p_secondary FOR UPDATE;
  IF pr.id IS NULL OR se.id IS NULL THEN RAISE EXCEPTION 'Person not found'; END IF;
  IF pr.deleted_at IS NOT NULL OR pr.merged_into_id IS NOT NULL THEN RAISE EXCEPTION 'The record to keep is archived or already merged'; END IF;
  IF se.merged_into_id IS NOT NULL THEN RAISE EXCEPTION 'The second record is already merged'; END IF;
  v_before := public._personnel_merge_card(pr); v_sec_before := public._personnel_merge_card(se);

  -- Overlapping time is never moved or added up: it stays on the archived record and is listed for staff.
  v_over := public._personnel_merge_overlaps(p_primary, p_secondary);
  SELECT COALESCE(array_agg(DISTINCT (x ->> 'secondary_stay')::uuid), '{}') INTO v_over_stays FROM jsonb_array_elements(v_over -> 'stays') x;
  SELECT COALESCE(array_agg(DISTINCT (x ->> 'secondary_entry')::uuid), '{}') INTO v_over_entries FROM jsonb_array_elements(v_over -> 'hours_only') x;
  SELECT v_over_entries || COALESCE(array_agg(te.id), '{}') INTO v_over_entries FROM public.time_entries te WHERE te.personnel_id = p_secondary AND te.visit_personnel_id = ANY (v_over_stays);

  -- What the second record owns before anything moves (this list is what Undo puts back).
  FOR t IN SELECT * FROM public._personnel_merge_targets() ORDER BY ord LOOP
    EXECUTE format('SELECT COALESCE(array_agg(id), ''{}'') FROM public.%I WHERE %I = $1 %s', t.tbl, t.col, CASE WHEN t.cond IS NULL THEN '' ELSE 'AND ' || t.cond END) INTO all_ids USING p_secondary;
    IF t.tbl = 'visit_personnel' THEN all_ids := ARRAY(SELECT unnest(all_ids) EXCEPT SELECT unnest(v_over_stays)); END IF;
    IF t.tbl = 'time_entries' THEN all_ids := ARRAY(SELECT unnest(all_ids) EXCEPT SELECT unnest(v_over_entries)); END IF;
    IF COALESCE(array_length(all_ids, 1), 0) > 0 THEN v_owned := v_owned || jsonb_build_object(t.tbl || '.' || t.col, to_jsonb(all_ids)); END IF;
  END LOOP;

  FOR t IN SELECT * FROM public._personnel_merge_targets() ORDER BY ord LOOP
    bad := '[]'::jsonb;
    FOR r IN SELECT (x #>> '{}')::uuid AS id FROM jsonb_array_elements(COALESCE(v_owned -> (t.tbl || '.' || t.col), '[]'::jsonb)) x LOOP
      BEGIN
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE id = $2 AND %I = $3', t.tbl, t.col, t.col) USING p_primary, r.id, p_secondary;
      EXCEPTION WHEN OTHERS THEN
        bad := bad || jsonb_build_object('id', r.id, 'why', SQLERRM);
      END;
    END LOOP;
    IF jsonb_array_length(bad) > 0 THEN v_left := v_left || jsonb_build_object(t.tbl || '.' || t.col, bad); END IF;
  END LOOP;

  -- Both phones and emails are kept: the verified one is primary, the other becomes the alternate.
  d_pr := right(regexp_replace(COALESCE(pr.phone, ''), '\D', '', 'g'), 10); d_se := right(regexp_replace(COALESCE(se.phone, ''), '\D', '', 'g'), 10);
  v_use_sec_phone := (d_se <> '' AND (d_pr = '' OR (pr.phone_verified_at IS NULL AND se.phone_verified_at IS NOT NULL)));
  v_phone := CASE WHEN v_use_sec_phone THEN se.phone ELSE pr.phone END;
  v_alt_phone := CASE WHEN d_pr <> '' AND d_se <> '' AND d_pr <> d_se THEN (CASE WHEN v_use_sec_phone THEN pr.phone ELSE se.phone END) ELSE pr.alt_phone END;
  v_use_sec_email := (COALESCE(btrim(se.email), '') <> '' AND (COALESCE(btrim(pr.email), '') = '' OR (pr.email_verified_at IS NULL AND se.email_verified_at IS NOT NULL)));
  v_email := CASE WHEN v_use_sec_email THEN se.email ELSE pr.email END;
  v_alt_email := CASE WHEN COALESCE(btrim(pr.email), '') <> '' AND COALESCE(btrim(se.email), '') <> '' AND lower(btrim(pr.email)) <> lower(btrim(se.email))
                      THEN (CASE WHEN v_use_sec_email THEN pr.email ELSE se.email END) ELSE pr.alt_email END;

  -- The archived record lets go of its sign-in first, so the kept record can take it.
  UPDATE public.personnel SET status = 'inactive', merged_into_id = p_primary, merged_at = now(), merged_by = v_actor,
         user_id = CASE WHEN pr.user_id IS NULL THEN NULL ELSE user_id END
   WHERE id = p_secondary;
  UPDATE public.personnel SET
         phone = v_phone, alt_phone = v_alt_phone, email = v_email, alt_email = v_alt_email,
         phone_verified_at = CASE WHEN v_use_sec_phone THEN se.phone_verified_at ELSE phone_verified_at END,
         phone_verified_source = CASE WHEN v_use_sec_phone THEN se.phone_verified_source ELSE phone_verified_source END,
         email_verified_at = CASE WHEN v_use_sec_email THEN se.email_verified_at ELSE email_verified_at END,
         email_verified_source = CASE WHEN v_use_sec_email THEN se.email_verified_source ELSE email_verified_source END,
         applicant_id = COALESCE(applicant_id, se.applicant_id), user_id = COALESCE(user_id, se.user_id),
         first_name = COALESCE(NULLIF(btrim(p_first_name), ''), first_name), last_name = COALESCE(NULLIF(btrim(p_last_name), ''), last_name),
         contact_confirm_requested_at = now(), contact_confirmed_at = NULL
   WHERE id = p_primary;
  -- The vendor link follows, unless the kept record already has an employer.
  IF pr.employer_customer_id IS NULL AND (pr.vendor_id IS NULL AND se.vendor_id IS NOT NULL OR pr.linked_vendor_id IS NULL AND se.linked_vendor_id IS NOT NULL) THEN
    BEGIN
      UPDATE public.personnel SET vendor_id = COALESCE(vendor_id, se.vendor_id), linked_vendor_id = COALESCE(linked_vendor_id, se.linked_vendor_id) WHERE id = p_primary;
    EXCEPTION WHEN OTHERS THEN v_notes := v_notes || to_jsonb('Vendor link not moved: ' || SQLERRM);
    END;
  END IF;

  SELECT public._personnel_merge_card(p) INTO v_after FROM public.personnel p WHERE p.id = p_primary;
  INSERT INTO public.personnel_merges (primary_id, secondary_id, merged_by, reason, snapshot)
  VALUES (p_primary, p_secondary, v_actor, btrim(p_reason), jsonb_build_object('primary_before', v_before, 'secondary_before', v_sec_before, 'primary_after', v_after,
          'owned', v_owned, 'left_for_review', v_left, 'overlaps', v_over, 'notes', v_notes))
  RETURNING id INTO v_merge_id;
  SELECT email INTO v_email_actor FROM auth.users WHERE id = v_actor;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, changes_before, changes_after, metadata, success)
  VALUES (v_actor, COALESCE(v_email_actor, 'system'), 'personnel_merge', 'personnel', p_primary, pr.personnel_number,
          jsonb_build_object('primary', v_before, 'secondary', v_sec_before), jsonb_build_object('primary', v_after),
          jsonb_build_object('merge_id', v_merge_id, 'secondary_id', p_secondary, 'reason', btrim(p_reason), 'left_for_review', v_left, 'overlaps', v_over, 'notes', v_notes), true);
  RETURN jsonb_build_object('merge_id', v_merge_id, 'primary_id', p_primary, 'secondary_id', p_secondary,
    'moved', (SELECT COALESCE(jsonb_object_agg(k, jsonb_array_length(v)), '{}'::jsonb) FROM jsonb_each(v_owned) AS e(k, v)),
    'left_for_review', v_left, 'overlaps', v_over, 'notes', v_notes);
END $$;
REVOKE ALL ON FUNCTION public.personnel_merge_execute(uuid, uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_merge_execute(uuid, uuid, text, text, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.personnel_merge_undo(p_merge_id uuid, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.personnel_merges; v_actor uuid := COALESCE(auth.uid(), p_actor); t record; r record; bad jsonb; v_left jsonb := '{}'::jsonb;
  pb jsonb; sb jsonb; v_email_actor text; v_back integer := 0; n integer;
BEGIN
  IF NOT public._personnel_merge_may(true) THEN RAISE EXCEPTION 'Only an admin can undo a merge' USING ERRCODE = '42501'; END IF;
  SELECT * INTO m FROM public.personnel_merges WHERE id = p_merge_id FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Merge not found'; END IF;
  IF m.undone_at IS NOT NULL THEN RAISE EXCEPTION 'This merge was already undone'; END IF;
  IF EXISTS (SELECT 1 FROM public.personnel_merges x WHERE x.undone_at IS NULL AND x.id <> m.id AND x.merged_at > m.merged_at AND (x.primary_id IN (m.primary_id, m.secondary_id) OR x.secondary_id IN (m.primary_id, m.secondary_id)))
    THEN RAISE EXCEPTION 'A later merge involves these records. Undo that one first.'; END IF;
  pb := m.snapshot -> 'primary_before'; sb := m.snapshot -> 'secondary_before';
  PERFORM 1 FROM public.personnel WHERE id IN (m.primary_id, m.secondary_id) FOR UPDATE;

  FOR t IN SELECT * FROM public._personnel_merge_targets() ORDER BY ord LOOP
    bad := '[]'::jsonb;
    FOR r IN SELECT (x #>> '{}')::uuid AS id FROM jsonb_array_elements(COALESCE(m.snapshot -> 'owned' -> (t.tbl || '.' || t.col), '[]'::jsonb)) x LOOP
      BEGIN
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE id = $2 AND %I = $3', t.tbl, t.col, t.col) USING m.secondary_id, r.id, m.primary_id;
        GET DIAGNOSTICS n = ROW_COUNT; v_back := v_back + n;
      EXCEPTION WHEN OTHERS THEN
        bad := bad || jsonb_build_object('id', r.id, 'why', SQLERRM);
      END;
    END LOOP;
    IF jsonb_array_length(bad) > 0 THEN v_left := v_left || jsonb_build_object(t.tbl || '.' || t.col, bad); END IF;
  END LOOP;

  -- The kept record lets go of anything it took, then both records get their own values back.
  UPDATE public.personnel SET user_id = NULLIF(pb ->> 'user_id', '')::uuid WHERE id = m.primary_id AND user_id IS DISTINCT FROM NULLIF(pb ->> 'user_id', '')::uuid;
  BEGIN
    UPDATE public.personnel SET vendor_id = NULLIF(pb ->> 'vendor_id', '')::uuid, linked_vendor_id = NULLIF(pb ->> 'linked_vendor_id', '')::uuid
     WHERE id = m.primary_id AND (vendor_id IS DISTINCT FROM NULLIF(pb ->> 'vendor_id', '')::uuid OR linked_vendor_id IS DISTINCT FROM NULLIF(pb ->> 'linked_vendor_id', '')::uuid);
  EXCEPTION WHEN OTHERS THEN v_left := v_left || jsonb_build_object('personnel.vendor_id', jsonb_build_array(jsonb_build_object('id', m.primary_id, 'why', SQLERRM)));
  END;
  UPDATE public.personnel SET phone = pb ->> 'phone', email = pb ->> 'email', alt_phone = pb ->> 'alt_phone', alt_email = pb ->> 'alt_email',
         first_name = pb ->> 'first_name', last_name = pb ->> 'last_name', applicant_id = NULLIF(pb ->> 'applicant_id', '')::uuid,
         phone_verified_at = NULLIF(pb ->> 'phone_verified_at', '')::timestamptz, phone_verified_source = pb ->> 'phone_verified_source',
         email_verified_at = NULLIF(pb ->> 'email_verified_at', '')::timestamptz, email_verified_source = pb ->> 'email_verified_source',
         contact_confirm_requested_at = NULLIF(pb ->> 'contact_confirm_requested_at', '')::timestamptz, contact_confirmed_at = NULLIF(pb ->> 'contact_confirmed_at', '')::timestamptz
   WHERE id = m.primary_id;
  UPDATE public.personnel SET status = (sb ->> 'status')::public.personnel_status, merged_into_id = NULLIF(sb ->> 'merged_into_id', '')::uuid,
         merged_at = NULLIF(sb ->> 'merged_at', '')::timestamptz, merged_by = NULLIF(sb ->> 'merged_by', '')::uuid, user_id = NULLIF(sb ->> 'user_id', '')::uuid
   WHERE id = m.secondary_id;

  UPDATE public.personnel_merges SET undone_at = now(), undone_by = v_actor, undo_note = jsonb_build_object('put_back', v_back, 'not_put_back', v_left) WHERE id = m.id;
  SELECT email INTO v_email_actor FROM auth.users WHERE id = v_actor;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
  VALUES (v_actor, COALESCE(v_email_actor, 'system'), 'personnel_merge_undo', 'personnel', m.primary_id, jsonb_build_object('primary', m.snapshot -> 'primary_after'),
          jsonb_build_object('primary', pb, 'secondary', sb), jsonb_build_object('merge_id', m.id, 'secondary_id', m.secondary_id, 'put_back', v_back, 'not_put_back', v_left), true);
  RETURN jsonb_build_object('merge_id', m.id, 'put_back', v_back, 'not_put_back', v_left);
END $$;
REVOKE ALL ON FUNCTION public.personnel_merge_undo(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_merge_undo(uuid, uuid) TO authenticated, service_role;

-- The worker's own "Confirm your contact info" after a merge.
CREATE OR REPLACE FUNCTION public.my_contact_confirmation()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('needed', p.contact_confirm_requested_at IS NOT NULL AND p.contact_confirmed_at IS NULL,
           'phone', p.phone, 'email', p.email, 'alt_phone', p.alt_phone, 'alt_email', p.alt_email)
    FROM public.personnel p
   WHERE p.user_id = (SELECT auth.uid()) AND p.deleted_at IS NULL AND p.merged_into_id IS NULL
   ORDER BY p.updated_at DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.my_contact_confirmation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_contact_confirmation() TO authenticated;

CREATE OR REPLACE FUNCTION public.confirm_my_contact(p_primary_phone text DEFAULT NULL, p_primary_email text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.personnel; v_swap_phone boolean := false; v_swap_email boolean := false; v_email_actor text;
BEGIN
  SELECT * INTO p FROM public.personnel WHERE user_id = auth.uid() AND deleted_at IS NULL AND merged_into_id IS NULL ORDER BY updated_at DESC LIMIT 1 FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'No worker record for this sign-in' USING ERRCODE = '42501'; END IF;
  -- Only the two numbers and the two emails already on file can be chosen as primary; nothing new is typed in here.
  IF p_primary_phone IS NOT NULL AND p.alt_phone IS NOT NULL
     AND right(regexp_replace(p_primary_phone, '\D', '', 'g'), 10) = right(regexp_replace(p.alt_phone, '\D', '', 'g'), 10) THEN v_swap_phone := true; END IF;
  IF p_primary_email IS NOT NULL AND p.alt_email IS NOT NULL AND lower(btrim(p_primary_email)) = lower(btrim(p.alt_email)) THEN v_swap_email := true; END IF;
  UPDATE public.personnel SET
         phone = CASE WHEN v_swap_phone THEN p.alt_phone ELSE phone END, alt_phone = CASE WHEN v_swap_phone THEN p.phone ELSE alt_phone END,
         phone_verified_at = CASE WHEN v_swap_phone THEN NULL ELSE phone_verified_at END, phone_verified_source = CASE WHEN v_swap_phone THEN NULL ELSE phone_verified_source END,
         email = CASE WHEN v_swap_email THEN p.alt_email ELSE email END, alt_email = CASE WHEN v_swap_email THEN p.email ELSE alt_email END,
         email_verified_at = CASE WHEN v_swap_email THEN NULL ELSE email_verified_at END, email_verified_source = CASE WHEN v_swap_email THEN NULL ELSE email_verified_source END,
         contact_confirmed_at = now()
   WHERE id = p.id;
  SELECT email INTO v_email_actor FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
  VALUES (auth.uid(), COALESCE(v_email_actor, 'worker'), 'contact_confirmed', 'personnel', p.id, '{}'::jsonb,
          jsonb_build_object('phone_switched', v_swap_phone, 'email_switched', v_swap_email), jsonb_build_object('personnel_name', btrim(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, ''))), true);
  RETURN public.my_contact_confirmation();
END $$;
REVOKE ALL ON FUNCTION public.confirm_my_contact(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_my_contact(text, text) TO authenticated;