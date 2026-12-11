ALTER TABLE public.assignment_arrivals
  ADD COLUMN work_date date,
  ADD COLUMN departed_at timestamptz,
  ADD COLUMN departed_lat double precision,
  ADD COLUMN departed_lng double precision,
  ADD COLUMN departed_accuracy_m double precision,
  ADD COLUMN eta_source text,
  ADD COLUMN eta_confirmed_at timestamptz,
  ADD COLUMN late_notified_at timestamptz,
  ADD COLUMN leave_by_at timestamptz,
  ADD COLUMN leave_reminder_sent_at timestamptz;
UPDATE public.assignment_arrivals a SET work_date = (COALESCE(a.report_at, a.created_at) AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'))::date
  FROM public.project_locations l WHERE l.id = a.location_id AND a.work_date IS NULL;
ALTER TABLE public.assignment_arrivals DROP CONSTRAINT assignment_arrivals_location_assignment_id_key;
CREATE UNIQUE INDEX assignment_arrivals_assignment_day_key ON public.assignment_arrivals (location_assignment_id, work_date);
COMMENT ON COLUMN public.assignment_arrivals.departed_at IS 'When the worker tapped Start route. One GPS point at that moment (departed_lat/lng) when they allowed it; nothing is tracked in between';
COMMENT ON COLUMN public.assignment_arrivals.eta_at IS 'Estimated arrival: saved commute, or straight-line distance x 1.3 at 45 mph, adjusted by the worker; never a routing lookup';
COMMENT ON COLUMN public.assignment_arrivals.eta_source IS 'commute | gps | home | typed';

ALTER TABLE public.location_assignments ADD COLUMN commute_minutes integer, ADD COLUMN commute_updated_at timestamptz;
COMMENT ON COLUMN public.location_assignments.commute_minutes IS 'Latest commute to this site (arrival minus departure). Only the latest value is kept';

ALTER TABLE public.personnel ADD COLUMN map_app text;
COMMENT ON COLUMN public.personnel.map_app IS 'Preferred map app for Start route: google | apple | waze';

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
                              'booked','checkin_open','checkin_last_call','unassigned_notice','leave_by') THEN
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