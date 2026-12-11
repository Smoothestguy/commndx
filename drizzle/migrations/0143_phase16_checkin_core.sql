-- A) texting rules
ALTER TABLE public.personnel ADD COLUMN IF NOT EXISTS worker_text_exempt boolean NOT NULL DEFAULT false;
GRANT SELECT (worker_text_exempt) ON public.personnel TO authenticated;
UPDATE public.personnel p SET worker_text_exempt = true
 WHERE p.deleted_at IS NULL AND NOT p.worker_text_exempt AND EXISTS (
   SELECT 1 FROM public.user_roles r
    WHERE r.role IN ('admin'::public.app_role, 'manager'::public.app_role, 'accounting'::public.app_role, 'user'::public.app_role)
      AND (r.user_id = p.user_id OR r.user_id IN (SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(btrim(p.email)))));
ALTER TABLE public.location_assignments ADD COLUMN IF NOT EXISTS report_date date;

-- B) per-site check-in settings (off until switched on)
ALTER TABLE public.project_locations
  ADD COLUMN IF NOT EXISTS checkin_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS checkin_open_hours integer NOT NULL DEFAULT 48,
  ADD COLUMN IF NOT EXISTS checkin_remind_hours integer NOT NULL DEFAULT 24,
  ADD COLUMN IF NOT EXISTS checkin_final_hours integer NOT NULL DEFAULT 14,
  ADD COLUMN IF NOT EXISTS checkin_deadline_hours integer NOT NULL DEFAULT 12,
  ADD COLUMN IF NOT EXISTS standby_auto_offer boolean NOT NULL DEFAULT false;
ALTER TABLE public.project_locations ADD CONSTRAINT project_locations_checkin_hours_chk
  CHECK (checkin_deadline_hours BETWEEN 1 AND 72 AND checkin_final_hours > checkin_deadline_hours
     AND checkin_remind_hours > checkin_final_hours AND checkin_open_hours > checkin_remind_hours AND checkin_open_hours <= 168);

CREATE TABLE public.assignment_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_assignment_id uuid NOT NULL REFERENCES public.location_assignments(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.project_locations(id) ON DELETE CASCADE,
  personnel_id uuid NOT NULL REFERENCES public.personnel(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  start_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','checked_in','cant_make_it','unassigned_no_checkin','kept','not_required','cancelled')),
  opens_at timestamptz NOT NULL,
  remind_at timestamptz,
  final_at timestamptz,
  deadline_at timestamptz NOT NULL,
  late_add boolean NOT NULL DEFAULT false,
  open_sent_at timestamptz, reminder_sent_at timestamptz, final_sent_at timestamptz,
  delivered_at timestamptz,
  call_list_at timestamptz,
  checked_in_at timestamptz,
  checked_in_via text CHECK (checked_in_via IS NULL OR checked_in_via IN ('link','phone','staff')),
  checked_in_by uuid,
  needs_ride boolean, needs_lodging boolean,
  on_my_way_at timestamptz, eta_minutes integer CHECK (eta_minutes IS NULL OR eta_minutes BETWEEN 0 AND 600),
  cant_reason text,
  unassigned_at timestamptz,
  prior_assigned_status text,
  kept_at timestamptz, kept_by uuid,
  reinstate_requested_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (location_assignment_id, start_date)
);
CREATE INDEX assignment_checkins_due_idx ON public.assignment_checkins (status, deadline_at);
CREATE INDEX assignment_checkins_location_idx ON public.assignment_checkins (location_id, start_date);
CREATE INDEX assignment_checkins_personnel_idx ON public.assignment_checkins (personnel_id);
ALTER TABLE public.assignment_checkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assignment_checkins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.assignment_checkins TO authenticated;
GRANT ALL ON public.assignment_checkins TO service_role;
CREATE POLICY "Office staff read check-ins" ON public.assignment_checkins FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))));

CREATE TABLE public.worker_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  personnel_id uuid REFERENCES public.personnel(id) ON DELETE CASCADE,
  location_id uuid REFERENCES public.project_locations(id) ON DELETE SET NULL,
  checkin_id uuid REFERENCES public.assignment_checkins(id) ON DELETE SET NULL,
  kind text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('sms','email','inapp')),
  to_hint text,
  subject text,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','delivered','failed','bounced','skipped')),
  provider_id text,
  error text,
  fallback_of uuid REFERENCES public.worker_messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX worker_messages_personnel_idx ON public.worker_messages (personnel_id, created_at DESC);
CREATE INDEX worker_messages_checkin_idx ON public.worker_messages (checkin_id);
CREATE INDEX worker_messages_provider_idx ON public.worker_messages (provider_id) WHERE provider_id IS NOT NULL;
ALTER TABLE public.worker_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.worker_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.worker_messages TO authenticated;
GRANT ALL ON public.worker_messages TO service_role;
CREATE POLICY "Admins and managers read worker messages" ON public.worker_messages FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)));

-- Keep anyway: a manager undoes a no-check-in unassign within 2 hours.
CREATE FUNCTION public.checkin_keep_anyway(p_checkin uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c record; v_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) THEN
    RAISE EXCEPTION 'Only an admin or manager can keep someone on' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM assignment_checkins WHERE id = p_checkin FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check-in not found'; END IF;
  IF c.status <> 'unassigned_no_checkin' THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_unassigned'); END IF;
  IF c.unassigned_at IS NULL OR c.unassigned_at < now() - interval '2 hours' THEN RETURN jsonb_build_object('ok', false, 'reason', 'too_late'); END IF;
  UPDATE location_assignments SET status = coalesce(c.prior_assigned_status, 'active'), unassigned_at = NULL WHERE id = c.location_assignment_id AND status = 'unassigned';
  UPDATE assignment_checkins SET status = 'kept', kept_at = now(), kept_by = auth.uid(), updated_at = now() WHERE id = c.id;
  SELECT trim(coalesce(first_name,'')||' '||coalesce(last_name,'')) INTO v_name FROM personnel WHERE id = c.personnel_id;
  INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
  VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'checkin_keep_anyway', 'personnel', c.personnel_id,
    jsonb_build_object('status', 'unassigned_no_checkin'), jsonb_build_object('status', 'kept'),
    jsonb_build_object('personnel_name', v_name, 'location_id', c.location_id, 'checkin_id', c.id, 'start_date', c.start_date), true);
  RETURN jsonb_build_object('ok', true);
END $function$;
REVOKE ALL ON FUNCTION public.checkin_keep_anyway(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkin_keep_anyway(uuid) TO authenticated, service_role;

-- Confirmed by phone: a manager checks someone in after speaking to them.
CREATE FUNCTION public.checkin_confirm_by_phone(p_checkin uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c record; v_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) THEN
    RAISE EXCEPTION 'Only an admin or manager can confirm by phone' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM assignment_checkins WHERE id = p_checkin FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check-in not found'; END IF;
  IF c.status <> 'booked' THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_booked'); END IF;
  UPDATE assignment_checkins SET status = 'checked_in', checked_in_at = now(), checked_in_via = 'phone', checked_in_by = auth.uid(), updated_at = now() WHERE id = c.id;
  SELECT trim(coalesce(first_name,'')||' '||coalesce(last_name,'')) INTO v_name FROM personnel WHERE id = c.personnel_id;
  INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
  VALUES (auth.uid(), coalesce(auth.jwt()->>'email', 'unknown'), 'checkin_confirmed_by_phone', 'personnel', c.personnel_id,
    jsonb_build_object('status', 'booked'), jsonb_build_object('status', 'checked_in'),
    jsonb_build_object('personnel_name', v_name, 'location_id', c.location_id, 'checkin_id', c.id, 'start_date', c.start_date), true);
  RETURN jsonb_build_object('ok', true);
END $function$;
REVOKE ALL ON FUNCTION public.checkin_confirm_by_phone(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkin_confirm_by_phone(uuid) TO authenticated, service_role;

-- Editable emails: allow the four check-in emails.
CREATE OR REPLACE FUNCTION public.email_templates_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_required text;
  v_uid uuid := auth.uid();
BEGIN
  IF NEW.template_key NOT IN ('onboarding_link','onboarding_resend','onboarding_complete','verification_code','application_edit','workforce_invite','portal_invitation',
                              'booked','checkin_open','checkin_last_call','unassigned_notice') THEN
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