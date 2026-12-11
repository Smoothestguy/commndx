ALTER TABLE public.project_locations
  ADD COLUMN IF NOT EXISTS leave_by_quiet_text boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS leave_by_quiet_text_by uuid,
  ADD COLUMN IF NOT EXISTS leave_by_quiet_text_at timestamptz;

ALTER TABLE public.location_assignments
  ADD COLUMN IF NOT EXISTS quiet_text_override boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quiet_text_override_by uuid,
  ADD COLUMN IF NOT EXISTS quiet_text_override_at timestamptz;

CREATE TABLE public.quiet_text_switch_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('site', 'person')),
  location_id uuid NOT NULL REFERENCES public.project_locations(id) ON DELETE CASCADE,
  location_assignment_id uuid REFERENCES public.location_assignments(id) ON DELETE CASCADE,
  personnel_id uuid REFERENCES public.personnel(id) ON DELETE CASCADE,
  enabled boolean NOT NULL,
  changed_by uuid,
  changed_by_name text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quiet_text_switch_log_location_idx ON public.quiet_text_switch_log (location_id, changed_at DESC);
CREATE INDEX quiet_text_switch_log_assignment_idx ON public.quiet_text_switch_log (location_assignment_id);
CREATE INDEX quiet_text_switch_log_personnel_idx ON public.quiet_text_switch_log (personnel_id);
ALTER TABLE public.quiet_text_switch_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quiet_text_switch_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quiet_text_switch_log TO authenticated;
GRANT ALL ON public.quiet_text_switch_log TO service_role;
CREATE POLICY "Admins and managers read quiet text switch log" ON public.quiet_text_switch_log
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::app_role)));

CREATE OR REPLACE FUNCTION public.log_quiet_text_switch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_name text;
  v_changed boolean;
BEGIN
  IF TG_TABLE_NAME = 'project_locations' THEN
    v_changed := NEW.leave_by_quiet_text IS DISTINCT FROM OLD.leave_by_quiet_text;
  ELSE
    v_changed := NEW.quiet_text_override IS DISTINCT FROM OLD.quiet_text_override;
  END IF;
  IF NOT v_changed THEN
    -- The stamps only ever change together with the switch.
    IF TG_TABLE_NAME = 'project_locations' THEN
      NEW.leave_by_quiet_text_by := OLD.leave_by_quiet_text_by; NEW.leave_by_quiet_text_at := OLD.leave_by_quiet_text_at;
    ELSE
      NEW.quiet_text_override_by := OLD.quiet_text_override_by; NEW.quiet_text_override_at := OLD.quiet_text_override_at;
    END IF;
    RETURN NEW;
  END IF;
  IF v_uid IS NOT NULL AND NOT (public.has_role(v_uid, 'admin'::app_role) OR public.has_role(v_uid, 'manager'::app_role)) THEN
    RAISE EXCEPTION 'Only an admin or manager can change quiet-hours texting' USING ERRCODE = '42501';
  END IF;
  IF v_uid IS NOT NULL THEN
    SELECT NULLIF(btrim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), '') INTO v_name FROM public.profiles WHERE id = v_uid;
  END IF;
  IF TG_TABLE_NAME = 'project_locations' THEN
    NEW.leave_by_quiet_text_by := v_uid; NEW.leave_by_quiet_text_at := now();
    INSERT INTO public.quiet_text_switch_log (scope, location_id, enabled, changed_by, changed_by_name)
    VALUES ('site', NEW.id, NEW.leave_by_quiet_text, v_uid, v_name);
  ELSE
    NEW.quiet_text_override_by := v_uid; NEW.quiet_text_override_at := now();
    INSERT INTO public.quiet_text_switch_log (scope, location_id, location_assignment_id, personnel_id, enabled, changed_by, changed_by_name)
    VALUES ('person', NEW.location_id, NEW.id, NEW.personnel_id, NEW.quiet_text_override, v_uid, v_name);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_quiet_text_switch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER project_locations_quiet_text_log BEFORE UPDATE ON public.project_locations
  FOR EACH ROW EXECUTE FUNCTION public.log_quiet_text_switch();
CREATE TRIGGER location_assignments_quiet_text_log BEFORE UPDATE ON public.location_assignments
  FOR EACH ROW EXECUTE FUNCTION public.log_quiet_text_switch();