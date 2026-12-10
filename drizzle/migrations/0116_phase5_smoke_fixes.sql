-- D: polished (EN/ES) job description proposal accepted by staff; the raw work_summary is never rewritten.
ALTER TABLE public.project_task_orders ADD COLUMN IF NOT EXISTS work_summary_polished jsonb;
COMMENT ON COLUMN public.project_task_orders.work_summary_polished IS 'Staff-accepted cleaned description: {source, en:{bullets,requirements}, es:{bullets,requirements}}. Shown publicly only while source equals work_summary.';

-- E1: a second submit inside the receipt window used to rotate the intake token and reject the first submit''s consents.
DO $$
DECLARE def text;
  old_txt text := 'intake_token=CASE WHEN client_submitted_at IS NOT DISTINCT FROM stamp THEN intake_token ELSE gen_random_uuid() END';
  new_txt text := 'intake_token=CASE WHEN client_submitted_at IS NOT DISTINCT FROM stamp OR intake_receipt_at>now()-interval ''30 minutes'' THEN intake_token ELSE gen_random_uuid() END';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO def FROM pg_proc p WHERE p.proname='submit_public_application' AND p.pronamespace='public'::regnamespace;
  IF def IS NULL OR position(old_txt in def)=0 THEN RAISE EXCEPTION 'submit_public_application: expected token rotation text not found'; END IF;
  EXECUTE replace(def, old_txt, new_txt);
END $$;

-- E2: the insert guard never saw a phone CHANGE, so an update could move a number onto a second applicant.
CREATE OR REPLACE FUNCTION public.guard_applicant_phone_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p text := public.normalize_phone(NEW.phone); other_id uuid;
BEGIN
  IF p IS NULL OR length(p) < 10 OR p IS NOT DISTINCT FROM public.normalize_phone(OLD.phone)
     OR coalesce(current_setting('app.allow_shared_phone', true), '') = 'on'
     OR NEW.merged_into_id IS NOT NULL OR NEW.status::text = 'archived' THEN RETURN NEW; END IF;
  SELECT x.id INTO other_id FROM public.applicants x
   WHERE public.normalize_phone(x.phone) = p AND x.id <> NEW.id AND x.merged_into_id IS NULL AND x.status::text <> 'archived'
   ORDER BY x.created_at LIMIT 1;
  IF other_id IS NULL THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Another applicant already uses this phone number. Open the existing applicant instead.' USING ERRCODE = 'DP002';
  END IF;
  -- Public and server paths must never fail an applicant: keep the old number and queue a review.
  IF NOT EXISTS (SELECT 1 FROM public.contact_review_items c WHERE c.status='open' AND c.reason='phone_belongs_to_other_applicant' AND c.matched_entity_id=other_id AND c.submission_entity_id=NEW.id) THEN
    INSERT INTO public.contact_review_items(source,reason,submitted_first_name,submitted_last_name,submitted_email,submitted_phone,matched_entity_type,matched_entity_id,submission_entity_type,submission_entity_id)
    VALUES('apply','phone_belongs_to_other_applicant',NEW.first_name,NEW.last_name,NEW.email,p,'applicant',other_id,'applicant',NEW.id);
  END IF;
  NEW.phone := OLD.phone;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_applicant_phone_update() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_zz_applicant_phone_update_guard ON public.applicants;
CREATE TRIGGER trg_zz_applicant_phone_update_guard BEFORE UPDATE OF phone ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.guard_applicant_phone_update();

-- E4/E5: digest also reports stuck needs-info applications and unfinished onboarding.
CREATE OR REPLACE FUNCTION public.recruiting_daily_digest()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_enabled boolean; x int; y int; z int; w int; ni int; ob int; n int := 0;
  v_key text := 'recruiting_digest_' || to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD');
BEGIN
  SELECT COALESCE((setting_value->>'digest_enabled')::boolean, true) INTO v_enabled
    FROM public.integration_settings WHERE setting_key = 'recruiting_settings';
  IF v_enabled IS FALSE THEN RETURN 0; END IF;

  SELECT count(*), count(*) FILTER (WHERE a.score >= 70) INTO x, y
    FROM public.applications a WHERE COALESCE(a.submitted_at, a.created_at) > now() - interval '24 hours';
  SELECT count(*) INTO z FROM public.applications a
   WHERE a.status IN ('submitted', 'updated') AND COALESCE(a.submitted_at, a.created_at) < now() - interval '7 days';
  SELECT count(DISTINCT jp.id) INTO w
    FROM public.job_postings jp JOIN public.applications a ON a.job_posting_id = jp.id
   WHERE NOT jp.is_open AND a.status IN ('submitted', 'updated', 'needs_info', 'reviewing')
     AND COALESCE(a.submitted_at, a.created_at) < now() - interval '14 days';
  SELECT count(*) INTO ni FROM public.applications a
   WHERE a.status = 'needs_info' AND a.updated_at < now() - interval '7 days';
  SELECT count(*) INTO ob FROM public.personnel p
   WHERE p.applicant_id IS NOT NULL AND p.status = 'active'
     AND COALESCE(p.onboarding_status, '') <> 'completed' AND p.created_at < now() - interval '7 days';
  IF x = 0 AND y = 0 AND z = 0 AND w = 0 AND ni = 0 AND ob = 0 THEN RETURN 0; END IF;

  INSERT INTO public.admin_notifications(user_id, title, message, notification_type, is_read, link_url, priority, group_key, metadata)
  SELECT ur.user_id, 'Recruiting digest',
         'Recruiting: ' || x || ' new in 24h, ' || y || ' scored 70+, ' || z || ' pending > 7 days, ' || w || ' postings ready to clean up, '
           || ni || ' waiting on applicant info > 7 days, ' || ob || ' hires with unfinished onboarding > 7 days',
         'recruiting_digest', false, '/staffing/applications', 'low', v_key,
         jsonb_build_object('new_24h', x, 'high_score', y, 'pending_over_7d', z, 'cleanup_postings', w, 'needs_info_over_7d', ni, 'onboarding_incomplete_over_7d', ob)
    FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin') ur
   WHERE NOT EXISTS (SELECT 1 FROM public.admin_notifications n2 WHERE n2.user_id = ur.user_id AND n2.group_key = v_key);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$function$;
REVOKE ALL ON FUNCTION public.recruiting_daily_digest() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recruiting_daily_digest() TO service_role;

-- E6: close incidents nobody has hit for 14 days, and the synthetic test incident. History stays in watchdog_actions.
CREATE OR REPLACE FUNCTION public.watchdog_auto_resolve_stale() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n int;
BEGIN
  WITH stale AS (
    SELECT i.id, i.status, i.last_seen FROM public.watchdog_incidents i
     WHERE i.status IN ('open','ignored','escalated')
       AND (i.last_seen < now() - interval '14 days' OR i.stage = 'test_event_trigger' OR i.signature LIKE '%test_event_trigger%')
     FOR UPDATE
  ), upd AS (
    UPDATE public.watchdog_incidents i SET status = 'resolved', updated_at = now() FROM stale s WHERE i.id = s.id RETURNING i.id
  ), logged AS (
    INSERT INTO public.watchdog_actions(incident_id, action_type, target, before, after, performed_by)
    SELECT s.id, 'auto_resolved', jsonb_build_object('reason', 'no new events in 14 days or test incident'),
           jsonb_build_object('status', s.status, 'last_seen', s.last_seen), jsonb_build_object('status', 'resolved'), 'watchdog'
      FROM stale s JOIN upd u ON u.id = s.id RETURNING 1
  ) SELECT count(*) INTO n FROM logged;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.watchdog_auto_resolve_stale() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.watchdog_auto_resolve_stale() TO service_role;