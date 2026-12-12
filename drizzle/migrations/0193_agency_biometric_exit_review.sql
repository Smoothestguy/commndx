ALTER TABLE public.biometric_review_items ADD COLUMN IF NOT EXISTS reason text;
COMMENT ON COLUMN public.biometric_review_items.reason IS 'Why the photo is listed: NULL = no work in 12 months (monthly job); left_agency = the agency worker left or was removed.';

-- An agency worker who leaves the agency or is removed goes onto the existing admin review list at once.
-- Flag only: the photo is deleted through the admin biometric-data function, never here.
CREATE OR REPLACE FUNCTION public.flag_biometric_on_agency_exit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_agency text; v_key text; n int := 0;
BEGIN
  IF OLD.vendor_id IS NULL THEN RETURN NEW; END IF;
  IF COALESCE(NEW.photo_url, '') = '' OR NEW.photo_url LIKE 'https://ui-avatars.com/%' THEN RETURN NEW; END IF;
  IF NOT ( NEW.vendor_id IS DISTINCT FROM OLD.vendor_id
        OR (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
        OR (NEW.status = 'do_not_hire' AND OLD.status IS DISTINCT FROM NEW.status) ) THEN RETURN NEW; END IF;
  SELECT v.name INTO v_agency FROM public.vendors v
   WHERE v.id = OLD.vendor_id
     AND (v.is_staffing_agency OR EXISTS (SELECT 1 FROM public.agency_worker_onboarding o WHERE o.personnel_id = NEW.id AND o.vendor_id = v.id));
  IF v_agency IS NULL THEN RETURN NEW; END IF;

  INSERT INTO public.biometric_review_items(entity_type, entity_id, last_activity, reason)
  VALUES ('personnel', NEW.id, (SELECT max(te.entry_date) FROM public.time_entries te WHERE te.personnel_id = NEW.id AND te.voided_at IS NULL), 'left_agency')
  ON CONFLICT (entity_type, entity_id) WHERE resolved_at IS NULL DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;

  IF n > 0 AND v_agency NOT ILIKE 'ZZ TEST%' THEN
    v_key := 'biometric_left_agency_' || to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD');
    INSERT INTO public.admin_notifications(user_id, title, message, notification_type, is_read, link_url, priority, group_key, metadata)
    SELECT ur.user_id, 'Face photo to review',
           'An agency worker left or was removed from their agency. Review their face photo in Settings → Recruiting.',
           'biometric_review', false, '/settings?tab=recruiting', 'low', v_key, jsonb_build_object('reason', 'left_agency')
      FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin') ur
     WHERE NOT EXISTS (SELECT 1 FROM public.admin_notifications n2 WHERE n2.user_id = ur.user_id AND n2.group_key = v_key);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.flag_biometric_on_agency_exit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_biometric_agency_exit ON public.personnel;
CREATE TRIGGER zz_biometric_agency_exit
AFTER UPDATE OF vendor_id, deleted_at, status ON public.personnel
FOR EACH ROW EXECUTE FUNCTION public.flag_biometric_on_agency_exit();