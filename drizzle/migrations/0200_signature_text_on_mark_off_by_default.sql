ALTER TABLE public.project_locations
  ADD COLUMN IF NOT EXISTS signature_text_on_mark boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signature_text_on_mark_by uuid,
  ADD COLUMN IF NOT EXISTS signature_text_on_mark_at timestamptz;
COMMENT ON COLUMN public.project_locations.signature_text_on_mark IS 'Texts each person a signature link when staff mark them on site from the day list. Off by default (owner, Dec 12 2026); the roster never texts.';

CREATE OR REPLACE FUNCTION public.log_signature_text_on_mark() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := (SELECT auth.uid()); v_name text; v_email text;
BEGIN
  IF NEW.signature_text_on_mark IS NOT DISTINCT FROM OLD.signature_text_on_mark THEN
    NEW.signature_text_on_mark_by := OLD.signature_text_on_mark_by; NEW.signature_text_on_mark_at := OLD.signature_text_on_mark_at;
    RETURN NEW;
  END IF;
  IF NOT public._is_staff_manager() THEN
    RAISE EXCEPTION 'Only an admin or manager can change signature texts for a site' USING ERRCODE = '42501';
  END IF;
  IF v_uid IS NOT NULL THEN
    SELECT NULLIF(btrim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''), email INTO v_name, v_email FROM public.profiles WHERE id = v_uid;
  END IF;
  NEW.signature_text_on_mark_by := v_uid; NEW.signature_text_on_mark_at := now();
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, changes_before, changes_after, metadata)
  VALUES (v_uid, COALESCE(v_email, ''), CASE WHEN NEW.signature_text_on_mark THEN 'signature_text_on_mark_on' ELSE 'signature_text_on_mark_off' END, 'project_location', NEW.id, true,
          jsonb_build_object('signature_text_on_mark', OLD.signature_text_on_mark), jsonb_build_object('signature_text_on_mark', NEW.signature_text_on_mark),
          jsonb_build_object('location_name', NEW.name, 'project_id', NEW.project_id, 'changed_by_name', v_name));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_signature_text_on_mark() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS project_locations_signature_text_log ON public.project_locations;
CREATE TRIGGER project_locations_signature_text_log BEFORE UPDATE ON public.project_locations
  FOR EACH ROW EXECUTE FUNCTION public.log_signature_text_on_mark();