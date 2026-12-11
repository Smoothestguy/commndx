ALTER TABLE public.agency_portal_users ADD COLUMN phone text, ADD COLUMN email_verified_until timestamptz;

-- Security: badge layout fields were readable by every signed-in account.
DROP POLICY "Authenticated users can view badge fields" ON public.badge_template_fields;
CREATE POLICY "Office staff can view badge fields" ON public.badge_template_fields FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))));

-- Team additions FF has to look at (the phone already belongs to someone outside the agency).
CREATE TABLE public.agency_team_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  first_name text NOT NULL, last_name text NOT NULL, phone text NOT NULL,
  matched_personnel_id uuid, matched_applicant_id uuid, reason text,
  status text NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'handled')),
  requested_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  handled_by uuid, handled_at timestamptz, handled_note text
);
CREATE INDEX agency_team_requests_vendor ON public.agency_team_requests (vendor_id, status);
GRANT SELECT, UPDATE ON public.agency_team_requests TO authenticated;
GRANT ALL ON public.agency_team_requests TO service_role;
ALTER TABLE public.agency_team_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read team requests" ON public.agency_team_requests FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers handle team requests" ON public.agency_team_requests FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY agency_portal_no_direct_access ON public.agency_team_requests AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

-- The agency's own people, with a fixed field list: name, last 4 of the phone, what the profile still misses.
CREATE FUNCTION public.agency_team_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'people', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
        'phone_last4', right(COALESCE(public.normalize_phone(p.phone), ''), 4),
        'added_at', p.created_at,
        'missing', COALESCE((SELECT jsonb_agg(jsonb_build_object('gap', g.gap, 'level', g.level) ORDER BY g.ord)
                               FROM public._profile_gaps_core('personnel', p.id, NULL) g WHERE g.gap NOT IN ('availability', 'work_auth', 'email')), '[]'::jsonb),
        'link', (SELECT jsonb_build_object('created_at', r.created_at, 'opened_at', r.opened_at, 'completed_at', r.completed_at, 'expires_at', r.expires_at)
                   FROM public.profile_update_requests r WHERE r.entity_type = 'personnel' AND r.entity_id = p.id ORDER BY r.created_at DESC LIMIT 1)
      ) ORDER BY p.last_name, p.first_name)
      FROM public.personnel p WHERE p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND p.status <> 'do_not_hire'), '[]'::jsonb),
    'in_review', (SELECT count(*) FROM public.agency_team_requests r WHERE r.vendor_id = vid AND r.status = 'review'));
END $fn$;

-- Add a worker. Always matches first; never creates a second record for a phone FF already has.
CREATE FUNCTION public.agency_team_add(p_first text, p_last text, p_phone text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); vname text; ph text := public.normalize_phone(p_phone);
  f text := btrim(COALESCE(p_first, '')); l text := btrim(COALESCE(p_last, '')); m record; app uuid; v_id uuid; why text;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  IF length(f) NOT BETWEEN 1 AND 60 OR length(l) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Enter the first and last name'; END IF;
  IF ph IS NULL OR length(ph) <> 10 THEN RAISE EXCEPTION 'Enter a 10-digit mobile number'; END IF;
  IF (SELECT count(*) FROM public.audit_logs a WHERE a.user_id = auth.uid() AND a.action_type IN ('agency_worker_added', 'agency_worker_review') AND a.created_at > now() - interval '1 day') >= 150 THEN
    RAISE EXCEPTION 'Daily limit reached. Try again tomorrow.';
  END IF;
  SELECT name INTO vname FROM public.vendors WHERE id = vid;

  SELECT d.personnel_id, d.reason, p.vendor_id INTO m FROM public.personnel_duplicate_match(f, l, NULL, ph) d JOIN public.personnel p ON p.id = d.personnel_id
   WHERE d.reason IN ('same_phone', 'same_email') LIMIT 1;
  IF m.personnel_id IS NOT NULL AND m.vendor_id = vid THEN RETURN jsonb_build_object('status', 'already_on_team'); END IF;
  IF m.personnel_id IS NULL THEN
    SELECT a.id INTO app FROM public.applicants a WHERE public.normalize_phone(a.phone) = ph AND a.merged_into_id IS NULL LIMIT 1;
  END IF;
  IF m.personnel_id IS NULL AND app IS NULL THEN
    BEGIN
      INSERT INTO public.personnel (first_name, last_name, phone, email, status, vendor_id, notes)
      VALUES (f, l, ph, 'phone-' || ph || '@no-email.fairfieldrg.com', 'active'::public.personnel_status, vid, 'Added by ' || vname || ' in the agency portal')
      RETURNING id INTO v_id;
    EXCEPTION WHEN SQLSTATE 'DP001' THEN v_id := NULL; why := 'duplicate guard';
    END;
    IF v_id IS NOT NULL THEN
      INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
      VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_worker_added', 'personnel', v_id, true, jsonb_build_object('vendor_id', vid));
      RETURN jsonb_build_object('status', 'added', 'id', v_id);
    END IF;
  END IF;

  -- Someone FF already has. Nothing is created and the agency learns nothing about that person.
  IF NOT EXISTS (SELECT 1 FROM public.agency_team_requests r WHERE r.vendor_id = vid AND r.phone = ph AND r.status = 'review') THEN
    INSERT INTO public.agency_team_requests (vendor_id, first_name, last_name, phone, matched_personnel_id, matched_applicant_id, reason, requested_by)
    VALUES (vid, f, l, ph, m.personnel_id, app, COALESCE(why, CASE WHEN m.personnel_id IS NOT NULL THEN 'phone matches a person on file' ELSE 'phone matches an applicant' END), auth.uid());
    INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
    VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_worker_review', 'vendor', vid, true, jsonb_build_object('matched_personnel_id', m.personnel_id, 'matched_applicant_id', app));
    IF vname NOT LIKE 'ZZ TEST%' THEN
      INSERT INTO public.admin_notifications (user_id, title, message, notification_type, is_read, priority, link_url, related_id, group_key)
      SELECT DISTINCT r.user_id, 'Agency team addition to review: ' || vname,
             vname || ' tried to add ' || f || ' ' || l || ' (phone ending ' || right(ph, 4) || '), who may already be in our records. Nobody was created.',
             'agency_team_review', false, 'normal', '/vendors/' || vid || '?tab=agency', vid, 'agency_team_review_' || vid
        FROM public.user_roles r WHERE r.role IN ('admin', 'manager');
    END IF;
  END IF;
  RETURN jsonb_build_object('status', 'review');
END $fn$;

-- A personal "finish your profile" link for one of the agency's own people. The page still asks for the phone code.
CREATE FUNCTION public.agency_team_link(p_personnel uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); tok text;
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.personnel p WHERE p.id = p_personnel AND p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL) THEN RAISE EXCEPTION 'Person not found'; END IF;
  IF (SELECT count(*) FROM public.profile_update_requests r WHERE r.created_by = auth.uid() AND r.created_at > now() - interval '1 day') >= 300 THEN RAISE EXCEPTION 'Daily limit reached. Try again tomorrow.'; END IF;
  tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO public.profile_update_requests (entity_type, entity_id, token_hash, created_by, expires_at)
  VALUES ('personnel', p_personnel, encode(extensions.digest(convert_to(tok, 'UTF8'), 'sha256'), 'hex'), auth.uid(), now() + interval '14 days');
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_profile_link_created', 'personnel', p_personnel, true, jsonb_build_object('vendor_id', vid));
  RETURN jsonb_build_object('path', '/profile/' || tok, 'expires_days', 14);
END $fn$;

REVOKE ALL ON FUNCTION public.agency_team_list(), public.agency_team_add(text, text, text), public.agency_team_link(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_team_list(), public.agency_team_add(text, text, text), public.agency_team_link(uuid) TO authenticated, service_role;