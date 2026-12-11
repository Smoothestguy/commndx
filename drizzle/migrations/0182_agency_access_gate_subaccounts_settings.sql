-- ---- Access limit ------------------------------------------------------------------------------------------------
CREATE TABLE public.agency_portal_allowed_calls (
  fn text PRIMARY KEY,
  min_role text NOT NULL CHECK (min_role IN ('agency_recruiter', 'agency_coordinator', 'agency_admin'))
);
GRANT ALL ON public.agency_portal_allowed_calls TO service_role;
ALTER TABLE public.agency_portal_allowed_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY agency_portal_no_direct_access ON public.agency_portal_allowed_calls AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));
INSERT INTO public.agency_portal_allowed_calls (fn, min_role) VALUES
  ('agency_portal_me', 'agency_recruiter'), ('agency_team_list', 'agency_recruiter'), ('agency_team_add', 'agency_recruiter'), ('agency_team_link', 'agency_recruiter'),
  ('agency_team_contact', 'agency_recruiter'), ('agency_portal_task_orders', 'agency_recruiter'), ('agency_ops_locations', 'agency_recruiter'), ('agency_ops_roster', 'agency_recruiter'),
  ('agency_proposals_portal', 'agency_coordinator'), ('agency_propose', 'agency_coordinator'), ('agency_proposal_withdraw', 'agency_coordinator'), ('agency_unassign_request', 'agency_coordinator'),
  ('agency_hours_portal', 'agency_coordinator'), ('agency_week_review', 'agency_coordinator'), ('agency_ops_attendance', 'agency_coordinator'), ('agency_ops_people_ok', 'agency_coordinator'),
  ('agency_ops_location_ok', 'agency_coordinator'), ('agency_invoices_portal', 'agency_coordinator'), ('agency_invoice_tracker_portal', 'agency_coordinator'),
  ('agency_invoice_submit', 'agency_admin'), ('agency_accept_terms', 'agency_admin'), ('agency_portal_users_list', 'agency_admin');

ALTER TABLE public.agency_portal_users DROP CONSTRAINT agency_portal_users_role_check, DROP CONSTRAINT agency_portal_users_status_check;
ALTER TABLE public.agency_portal_users
  ADD CONSTRAINT agency_portal_users_role_check CHECK (role IN ('agency_admin', 'agency_coordinator', 'agency_recruiter')),
  ADD CONSTRAINT agency_portal_users_status_check CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),
  ADD COLUMN suspended_at timestamptz, ADD COLUMN suspended_by uuid;

-- Runs before every API request once switched on. Anything that is not a function call, or not an agency login, passes untouched.
-- An agency login may call only the functions listed for its role; everything else is refused here, whatever the function itself allows.
CREATE FUNCTION public.agency_request_gate() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_path text; v_fn text; v_uid uuid; v_role text; v_min text; v_refuse boolean := false;
BEGIN
  BEGIN
    v_path := current_setting('request.path', true);
    IF v_path IS NULL OR v_path NOT LIKE '/rpc/%' THEN RETURN; END IF;
    v_uid := auth.uid();
    IF v_uid IS NULL THEN RETURN; END IF;
    SELECT u.role INTO v_role FROM public.agency_portal_users u WHERE u.user_id = v_uid ORDER BY (u.status = 'active') DESC LIMIT 1;
    IF v_role IS NULL OR public.is_office_staff(v_uid) THEN RETURN; END IF;
    v_fn := split_part(substr(v_path, 6), '/', 1);
    SELECT c.min_role INTO v_min FROM public.agency_portal_allowed_calls c WHERE c.fn = v_fn;
    v_refuse := v_min IS NULL
      OR (v_min = 'agency_admin' AND v_role <> 'agency_admin')
      OR (v_min = 'agency_coordinator' AND v_role = 'agency_recruiter');
  EXCEPTION WHEN OTHERS THEN
    RETURN; -- never take the app down because of this check
  END;
  IF v_refuse THEN RAISE EXCEPTION 'Not available in the agency portal' USING ERRCODE = '42501'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.agency_request_gate() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_request_gate() TO anon, authenticated, service_role, authenticator;

-- ---- Sub-account requests --------------------------------------------------------------------------------------
CREATE TABLE public.agency_account_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 120),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  role text NOT NULL CHECK (role IN ('agency_recruiter', 'agency_coordinator')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'cancelled')),
  requested_by uuid, requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid, decided_at timestamptz, decision_note text,
  portal_user_id uuid REFERENCES public.agency_portal_users(id)
);
CREATE UNIQUE INDEX agency_account_requests_pending ON public.agency_account_requests (email) WHERE status = 'pending';
CREATE INDEX agency_account_requests_vendor ON public.agency_account_requests (vendor_id, status);
CREATE INDEX agency_account_requests_user ON public.agency_account_requests (portal_user_id);
GRANT SELECT ON public.agency_account_requests TO authenticated;
GRANT ALL ON public.agency_account_requests TO service_role;
ALTER TABLE public.agency_account_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read agency account requests" ON public.agency_account_requests FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY agency_portal_no_direct_access ON public.agency_account_requests AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

-- ---- Agency settings -------------------------------------------------------------------------------------------
CREATE TABLE public.agency_settings (
  vendor_id uuid PRIMARY KEY REFERENCES public.vendors(id),
  display_name text CHECK (display_name IS NULL OR length(btrim(display_name)) BETWEEN 2 AND 120),
  contact_name text CHECK (contact_name IS NULL OR length(contact_name) <= 120),
  contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^[0-9]{10}$'),
  logo_path text,
  updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.agency_settings TO authenticated;
GRANT ALL ON public.agency_settings TO service_role;
ALTER TABLE public.agency_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff read agency settings" ON public.agency_settings FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))));
CREATE POLICY agency_portal_no_direct_access ON public.agency_settings AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.agency_portal_me() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object('agency_name', COALESCE(NULLIF(btrim(s.display_name), ''), v.name), 'logo_url', v.logo_url, 'role', u.role, 'full_name', u.full_name, 'email', u.email)
    FROM public.agency_portal_users u JOIN public.vendors v ON v.id = u.vendor_id LEFT JOIN public.agency_settings s ON s.vendor_id = v.id
   WHERE u.user_id = auth.uid() AND u.status = 'active' AND u.vendor_id = public.agency_vendor_for(auth.uid()) LIMIT 1;
$fn$;

-- Settings -> Emails may save the agency portal invitation.
CREATE OR REPLACE FUNCTION public.email_templates_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE
  v_required text;
  v_uid uuid := auth.uid();
BEGIN
  IF NEW.template_key NOT IN ('onboarding_link','onboarding_resend','onboarding_complete','verification_code','application_edit','workforce_invite','portal_invitation',
                              'booked','checkin_open','checkin_last_call','unassigned_notice','leave_by','agency_invoice_approved','agency_portal_invite') THEN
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