-- ============ Phase 7: profile gaps + unified invite candidates ============

ALTER TABLE public.applicants ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz, ADD COLUMN IF NOT EXISTS terms_version text;
ALTER TABLE public.personnel  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz, ADD COLUMN IF NOT EXISTS terms_version text;

-- Current consent wording versions. The first entry of each list is the one written by new consents.
CREATE OR REPLACE FUNCTION public.current_consent_versions() RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'biometric', jsonb_build_array('bio-v1-2026-12'),
    'sms',       jsonb_build_array('sms-v5-2026-12-profile', 'sms-v4-2026-12-terms-sms'),
    'terms',     jsonb_build_array('terms-v1-2026-12'))
$$;

-- Single source of truth for what a profile is missing. level: required | recommended | optional.
CREATE OR REPLACE FUNCTION public._profile_gaps_core(p_type text, p_id uuid, p_posting_id uuid DEFAULT NULL)
RETURNS TABLE(gap text, level text, reason text, ord integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH v AS (SELECT public.current_consent_versions() AS j),
  tpl AS (
    SELECT COALESCE((SELECT COALESCE((t.settings->'coreFields'->>'profilePicture')::boolean, false)
                        AND COALESCE((t.settings->>'requireProfilePhoto')::boolean, true)
                       FROM public.job_postings jp JOIN public.application_form_templates t ON t.id = jp.form_template_id
                      WHERE jp.id = p_posting_id), false) AS photo_required
  ), s AS (
    SELECT (NULLIF(a.photo_url, '') IS NOT NULL) AS has_photo,
           (a.biometric_consent_at IS NOT NULL) AS bio_any,
           COALESCE(a.biometric_consent_at IS NOT NULL AND v.j->'biometric' ? a.biometric_consent_version, false) AS bio_cur,
           (a.sms_consent_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = a.id AND x.sms_consent)) AS sms_any,
           COALESCE(a.sms_consent_at IS NOT NULL AND v.j->'sms' ? a.sms_consent_version, false) AS sms_cur,
           COALESCE(a.sms_opted_out, false) AS opted,
           (a.terms_accepted_at IS NOT NULL) AS terms_any,
           COALESCE(a.terms_accepted_at IS NOT NULL AND v.j->'terms' ? a.terms_version, false) AS terms_cur,
           (NULLIF(btrim(a.email), '') IS NOT NULL AND a.email NOT LIKE '%@no-email.fairfieldrg.com') AS has_email,
           (NULLIF(btrim(a.home_zip), '') IS NOT NULL) AS has_zip,
           true AS tracks_av, a.availability_updated_at AS av_at,
           EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = a.id AND NULLIF(x.answers->>'work_auth', '') IS NOT NULL) AS wa
      FROM public.applicants a CROSS JOIN v
     WHERE p_type = 'applicant' AND a.id = p_id
    UNION ALL
    SELECT (COALESCE(NULLIF(p.photo_url, ''), NULLIF(a.photo_url, '')) IS NOT NULL),
           (p.biometric_consent_at IS NOT NULL OR a.biometric_consent_at IS NOT NULL),
           COALESCE(p.biometric_consent_at IS NOT NULL AND v.j->'biometric' ? p.biometric_consent_version, false)
             OR COALESCE(a.biometric_consent_at IS NOT NULL AND v.j->'biometric' ? a.biometric_consent_version, false),
           (p.sms_consent_at IS NOT NULL OR a.sms_consent_at IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND x.sms_consent)),
           COALESCE(p.sms_consent_at IS NOT NULL AND v.j->'sms' ? p.sms_consent_version, false)
             OR COALESCE(a.sms_consent_at IS NOT NULL AND v.j->'sms' ? a.sms_consent_version, false),
           (COALESCE(p.sms_opted_out, false) OR COALESCE(a.sms_opted_out, false)),
           (p.terms_accepted_at IS NOT NULL OR a.terms_accepted_at IS NOT NULL),
           COALESCE(p.terms_accepted_at IS NOT NULL AND v.j->'terms' ? p.terms_version, false)
             OR COALESCE(a.terms_accepted_at IS NOT NULL AND v.j->'terms' ? a.terms_version, false),
           (NULLIF(btrim(p.email), '') IS NOT NULL AND p.email NOT LIKE '%@no-email.fairfieldrg.com'),
           (COALESCE(NULLIF(btrim(p.zip), ''), NULLIF(btrim(a.home_zip), '')) IS NOT NULL),
           (p.applicant_id IS NOT NULL), a.availability_updated_at,
           (p.work_authorization_type IS NOT NULL OR NULLIF(btrim(p.citizenship_status), '') IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND NULLIF(x.answers->>'work_auth', '') IS NOT NULL))
      FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id CROSS JOIN v
     WHERE p_type = 'personnel' AND p.id = p_id
  )
  SELECT g.gap, g.level, g.reason, g.ord
    FROM s CROSS JOIN tpl CROSS JOIN LATERAL (VALUES
      ('photo', CASE WHEN tpl.photo_required THEN 'required' ELSE 'recommended' END, 'No profile photo', 1, NOT s.has_photo),
      ('biometric_consent', CASE WHEN tpl.photo_required THEN 'required' ELSE 'recommended' END,
         CASE WHEN s.bio_any THEN 'Biometric consent is an older version' ELSE 'Photo on file without biometric consent' END, 2, s.has_photo AND NOT s.bio_cur),
      ('terms', 'required', CASE WHEN s.terms_any THEN 'Terms accepted on an older version' ELSE 'Current terms not accepted' END, 3, NOT s.terms_cur),
      ('zip', 'required', 'No home ZIP', 4, NOT s.has_zip),
      ('availability', 'recommended', CASE WHEN s.av_at IS NULL THEN 'Availability unknown' ELSE 'Availability not updated in 30 days' END, 5,
         s.tracks_av AND (s.av_at IS NULL OR s.av_at < now() - interval '30 days')),
      ('sms_consent', 'optional', CASE WHEN s.sms_any THEN 'Text consent is an older version' ELSE 'No text consent' END, 6, NOT s.opted AND NOT s.sms_cur),
      ('email', 'optional', 'No email (needed for onboarding)', 7, NOT s.has_email),
      ('work_auth', 'optional', 'Work authorization not answered', 8, NOT s.wa)
    ) AS g(gap, level, reason, ord, missing)
   WHERE g.missing
$$;
REVOKE ALL ON FUNCTION public._profile_gaps_core(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._profile_gaps_core(text, uuid, uuid) TO service_role;

-- Staff, or the worker reading their own profile.
CREATE OR REPLACE FUNCTION public.profile_gaps(p_entity_type text, p_entity_id uuid)
RETURNS TABLE(gap text, level text, reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT g.gap, g.level, g.reason
    FROM public._profile_gaps_core(p_entity_type, p_entity_id, NULL) g
   WHERE (SELECT public._is_staff_manager())
      OR (p_entity_type = 'personnel' AND EXISTS (SELECT 1 FROM public.personnel p WHERE p.id = p_entity_id AND p.user_id = (SELECT auth.uid())))
   ORDER BY g.ord
$$;
REVOKE ALL ON FUNCTION public.profile_gaps(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profile_gaps(text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.profile_gaps_batch(p_entity_type text, p_ids uuid[])
RETURNS TABLE(entity_id uuid, gaps jsonb, complete boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT i.id,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('gap', g.gap, 'level', g.level, 'reason', g.reason) ORDER BY g.ord)
                     FROM public._profile_gaps_core(p_entity_type, i.id, NULL) g), '[]'::jsonb),
         NOT EXISTS (SELECT 1 FROM public._profile_gaps_core(p_entity_type, i.id, NULL) g WHERE g.level <> 'optional')
    FROM unnest(p_ids) AS i(id)
   WHERE (SELECT public._is_staff_manager())
$$;
REVOKE ALL ON FUNCTION public.profile_gaps_batch(text, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profile_gaps_batch(text, uuid[]) TO authenticated, service_role;

-- Server-only writer for the "Finish your profile" card. Every key is optional; unknown keys are ignored.
CREATE OR REPLACE FUNCTION public.save_profile_update(p_type text, p_id uuid, p_patch jsonb, p_posting_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v jsonb := public.current_consent_versions();
  v_now timestamptz := now();
  v_app uuid; v_per uuid;
  v_photo text := NULLIF(btrim(p_patch->>'photo_url'), '');
  v_bio boolean := COALESCE((p_patch->>'biometric_consent')::boolean, false);
  v_zip text := NULLIF(btrim(p_patch->>'zip'), '');
  v_email text := lower(NULLIF(btrim(p_patch->>'email'), ''));
  v_start text := NULLIF(btrim(p_patch->>'available_start'), '');
  v_days text := NULLIF(btrim(p_patch->>'days_per_week'), '');
  v_shift text := NULLIF(btrim(p_patch->>'shift_pref'), '');
  v_wa text := NULLIF(btrim(p_patch->>'work_auth'), '');
  v_lang text := NULLIF(btrim(p_patch->>'language'), '');
  v_ans jsonb := '{}'::jsonb;
  v_status text; v_from date;
  v_err text[] := '{}';
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  IF p_type = 'applicant' THEN
    SELECT a.id INTO v_app FROM public.applicants a WHERE a.id = p_id AND a.merged_into_id IS NULL;
  ELSIF p_type = 'personnel' THEN
    SELECT p.id, p.applicant_id INTO v_per, v_app FROM public.personnel p WHERE p.id = p_id AND p.deleted_at IS NULL AND p.merged_into_id IS NULL;
  END IF;
  IF v_app IS NULL AND v_per IS NULL THEN RAISE EXCEPTION 'profile not found' USING ERRCODE = 'P0002'; END IF;

  -- A face photo is only ever stored together with its biometric consent.
  IF v_bio THEN
    IF v_app IS NOT NULL THEN
      UPDATE public.applicants SET photo_url = COALESCE(v_photo, photo_url), biometric_consent_at = v_now, biometric_consent_version = v->'biometric'->>0,
             photo_consent_at = COALESCE(photo_consent_at, v_now), photo_consent_version = COALESCE(photo_consent_version, v->'biometric'->>0)
       WHERE id = v_app AND (v_photo IS NOT NULL OR NULLIF(photo_url, '') IS NOT NULL);
    END IF;
    IF v_per IS NOT NULL THEN
      UPDATE public.personnel SET photo_url = COALESCE(v_photo, photo_url), biometric_consent_at = v_now, biometric_consent_version = v->'biometric'->>0,
             photo_consent_at = COALESCE(photo_consent_at, v_now), photo_consent_version = COALESCE(photo_consent_version, v->'biometric'->>0)
       WHERE id = v_per AND (v_photo IS NOT NULL OR NULLIF(photo_url, '') IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.applicants a WHERE a.id = v_app AND NULLIF(a.photo_url, '') IS NOT NULL));
    END IF;
  END IF;

  IF COALESCE((p_patch->>'terms')::boolean, false) THEN
    IF v_app IS NOT NULL THEN UPDATE public.applicants SET terms_accepted_at = v_now, terms_version = v->'terms'->>0 WHERE id = v_app; END IF;
    IF v_per IS NOT NULL THEN UPDATE public.personnel SET terms_accepted_at = v_now, terms_version = v->'terms'->>0 WHERE id = v_per; END IF;
  END IF;

  -- Optional text consent given on the profile card (its own checkbox, never bundled).
  IF COALESCE((p_patch->>'sms_consent')::boolean, false) THEN
    IF v_app IS NOT NULL THEN UPDATE public.applicants SET sms_consent_at = v_now, sms_consent_version = v->'sms'->>0 WHERE id = v_app; END IF;
    IF v_per IS NOT NULL THEN UPDATE public.personnel SET sms_consent_at = v_now, sms_consent_version = v->'sms'->>0 WHERE id = v_per; END IF;
  END IF;

  IF v_lang IN ('en', 'es') AND v_app IS NOT NULL THEN
    UPDATE public.applicants SET consent_language = v_lang WHERE id = v_app;
  END IF;

  IF v_zip IS NOT NULL THEN
    IF v_zip !~ '^\d{5}$' THEN v_err := v_err || 'zip';
    ELSE
      IF v_app IS NOT NULL THEN UPDATE public.applicants SET home_zip = v_zip WHERE id = v_app AND NULLIF(btrim(home_zip), '') IS DISTINCT FROM v_zip; END IF;
      IF v_per IS NOT NULL THEN UPDATE public.personnel SET zip = v_zip WHERE id = v_per AND NULLIF(btrim(zip), '') IS NULL; END IF;
    END IF;
  END IF;

  -- Email fills an empty or stand-in address only; an address already used by someone else is reported, not forced.
  IF v_email IS NOT NULL THEN
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR v_email LIKE '%@no-email.fairfieldrg.com' THEN v_err := v_err || 'email';
    ELSE
      BEGIN
        IF v_app IS NOT NULL THEN
          UPDATE public.applicants SET email = v_email WHERE id = v_app AND (NULLIF(btrim(email), '') IS NULL OR email LIKE '%@no-email.fairfieldrg.com');
        END IF;
        IF v_per IS NOT NULL THEN
          UPDATE public.personnel SET email = v_email WHERE id = v_per AND (NULLIF(btrim(email), '') IS NULL OR email LIKE '%@no-email.fairfieldrg.com');
        END IF;
      EXCEPTION WHEN OTHERS THEN v_err := v_err || 'email';
      END;
    END IF;
  END IF;

  -- Availability: the chip answer also sets the person's availability status (same values the 1/2/3 text replies use).
  IF v_start IS NOT NULL THEN
    IF v_start ~ '^\d{4}-\d{2}-\d{2}$' THEN v_from := v_start::date; v_status := CASE WHEN v_from <= current_date + 3 THEN 'available' ELSE 'available_soon' END;
    ELSIF v_start IN ('Today', 'Within 3 days', 'Immediately') THEN v_status := 'available';
    ELSIF v_start IN ('Within a week', 'Within 1 week', 'Within 2 weeks') THEN v_status := 'available_soon'; v_from := current_date + 7;
    ELSIF v_start IN ('Later', 'Other') THEN v_status := 'unavailable';
    ELSE v_err := v_err || 'available_start'; END IF;
    IF v_status IS NOT NULL THEN
      v_ans := v_ans || jsonb_build_object('available_start', v_start);
      IF v_app IS NOT NULL THEN
        UPDATE public.applicants SET availability_status = v_status, available_from = v_from, availability_updated_at = v_now WHERE id = v_app;
      END IF;
    END IF;
  END IF;
  IF v_days IS NOT NULL THEN IF v_days ~ '^[1-7]$' THEN v_ans := v_ans || jsonb_build_object('days_per_week', v_days); ELSE v_err := v_err || 'days_per_week'; END IF; END IF;
  IF v_shift IS NOT NULL THEN IF v_shift IN ('Day', 'Night', 'Either') THEN v_ans := v_ans || jsonb_build_object('shift_pref', v_shift); ELSE v_err := v_err || 'shift_pref'; END IF; END IF;
  IF v_wa IS NOT NULL THEN IF v_wa IN ('Yes', 'No') THEN v_ans := v_ans || jsonb_build_object('work_auth', v_wa); ELSE v_err := v_err || 'work_auth'; END IF; END IF;

  -- Schedule answers live on the person's most recent application (what scoring and Workforce filters read).
  IF v_ans <> '{}'::jsonb AND v_app IS NOT NULL THEN
    UPDATE public.applications SET answers = COALESCE(answers, '{}'::jsonb) || v_ans
     WHERE id = (SELECT x.id FROM public.applications x WHERE x.applicant_id = v_app ORDER BY x.created_at DESC LIMIT 1);
  END IF;

  RETURN jsonb_build_object(
    'errors', to_jsonb(v_err),
    'gaps', COALESCE((SELECT jsonb_agg(jsonb_build_object('gap', g.gap, 'level', g.level, 'reason', g.reason) ORDER BY g.ord)
                        FROM public._profile_gaps_core(p_type, p_id, p_posting_id) g), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.save_profile_update(text, uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_profile_update(text, uuid, jsonb, uuid) TO service_role;

-- Personal "update your profile" links staff text to one person.
CREATE TABLE public.profile_update_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('applicant', 'personnel')),
  entity_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  opened_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz NOT NULL
);
CREATE INDEX profile_update_requests_entity_idx ON public.profile_update_requests (entity_type, entity_id, created_at DESC);
GRANT SELECT ON public.profile_update_requests TO authenticated;
GRANT ALL ON public.profile_update_requests TO service_role;
ALTER TABLE public.profile_update_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read profile update requests" ON public.profile_update_requests FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));

-- Every invite text sent from the Invite candidates screen (also covers workers with no applicant record).
CREATE TABLE public.candidate_invite_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_posting_id uuid NOT NULL REFERENCES public.job_postings(id) ON DELETE CASCADE,
  position_id uuid,
  kind text NOT NULL CHECK (kind IN ('worker', 'applicant')),
  personnel_id uuid,
  applicant_id uuid,
  source text NOT NULL,
  language text NOT NULL DEFAULT 'en',
  status text NOT NULL CHECK (status IN ('sent', 'failed')),
  error text,
  quick_invite_id uuid,
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX candidate_invite_log_posting_idx ON public.candidate_invite_log (job_posting_id, created_at DESC);
CREATE INDEX candidate_invite_log_personnel_idx ON public.candidate_invite_log (personnel_id, created_at DESC) WHERE personnel_id IS NOT NULL;
CREATE INDEX candidate_invite_log_applicant_idx ON public.candidate_invite_log (applicant_id, created_at DESC) WHERE applicant_id IS NOT NULL;
GRANT SELECT ON public.candidate_invite_log TO authenticated;
GRANT ALL ON public.candidate_invite_log TO service_role;
ALTER TABLE public.candidate_invite_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read candidate invite log" ON public.candidate_invite_log FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));

-- Full candidate pool for one posting (optionally one position). Service-only: carries phone numbers.
-- hidden_reason marks people who must never be offered or texted; the staff list and the sender both honor it.
CREATE OR REPLACE FUNCTION public._invite_candidates_core(p_posting_id uuid, p_position_id uuid DEFAULT NULL)
RETURNS TABLE(key text, kind text, personnel_id uuid, applicant_id uuid, full_name text, first_name text, phone text, lang text,
              on_bench boolean, rating numeric, miles numeric, availability_status text, available_from date,
              last_project_name text, last_worked_on date, last_applied_on date, match_reason text, skill_match boolean,
              has_consent boolean, profile_complete boolean, hidden_reason text, invited_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH t AS (
    SELECT jp.id AS posting_id, o.id AS to_id, o.project_id,
           COALESCE(o.location_lat, pr.site_lat) AS lat, COALESCE(o.location_lng, pr.site_lng) AS lng
      FROM public.job_postings jp JOIN public.project_task_orders o ON o.id = jp.task_order_id
      LEFT JOIN public.projects pr ON pr.id = o.project_id
     WHERE jp.id = p_posting_id
  ), pos AS (
    SELECT tp.id, tp.position_label, lower(btrim(tp.position_label)) AS lbl,
           public.position_capability_category_ids(tp.position_label) AS cats
      FROM public.task_order_positions tp JOIN t ON t.to_id = tp.task_order_id
     WHERE p_position_id IS NULL OR tp.id = p_position_id
  ), pc AS (
    SELECT COALESCE(array_agg(DISTINCT c.c) FILTER (WHERE c.c IS NOT NULL), '{}'::uuid[]) AS cats,
           COALESCE(array_agg(DISTINCT pos.lbl), '{}'::text[]) AS lbls
      FROM pos LEFT JOIN LATERAL unnest(pos.cats) AS c(c) ON true
  ), base AS (
    SELECT 'worker'::text AS kind, p.id AS pid, p.applicant_id AS aid,
           btrim(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')) AS nm, p.first_name AS fn,
           public.normalize_phone(COALESCE(NULLIF(p.phone, ''), a.phone)) AS ph, a.consent_language AS lang,
           COALESCE(p.on_bench, false) AS bench, p.rating,
           public.haversine_miles(COALESCE(p.home_lat, a.home_lat), COALESCE(p.home_lng, a.home_lng), t.lat, t.lng)::numeric AS miles,
           COALESCE(a.availability_status, 'unknown') AS av, a.available_from AS av_from,
           lp.name AS last_project, lp.worked_on,
           (SELECT max(x.created_at)::date FROM public.applications x WHERE x.applicant_id = p.applicant_id) AS applied_on,
           ARRAY(SELECT ac.category_id FROM public.applicant_capabilities ac WHERE ac.applicant_id = p.applicant_id)
             || ARRAY(SELECT DISTINCT c FROM public.personnel_capabilities pcap, unnest(public.position_capability_category_ids(pcap.capability)) c WHERE pcap.personnel_id = p.id)
             || ARRAY(SELECT DISTINCT c FROM (SELECT DISTINCT w.work_classification FROM public.personnel_project_assignments w
                                               WHERE w.personnel_id = p.id AND w.work_classification IS NOT NULL) w2,
                                              unnest(public.position_capability_category_ids(w2.work_classification)) c) AS cats,
           ARRAY(SELECT DISTINCT lower(btrim(w.work_classification)) FROM public.personnel_project_assignments w
                  WHERE w.personnel_id = p.id AND w.work_classification IS NOT NULL) AS roles,
           'Worked as '::text AS role_prefix,
           (p.status = 'do_not_hire' OR COALESCE(a.do_not_rehire, false)
             OR EXISTS (SELECT 1 FROM public.personnel_assignment_ratings r WHERE r.personnel_id = p.id AND r.would_rehire = false)) AS dnr,
           (COALESCE(p.sms_opted_out, false) OR COALESCE(a.sms_opted_out, false)) AS opted,
           (p.sms_consent_at IS NOT NULL OR a.sms_consent_at IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND x.sms_consent)) AS consent,
           EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND x.job_posting_id = t.posting_id) AS applied,
           EXISTS (SELECT 1 FROM public.personnel_project_assignments x
                    WHERE x.personnel_id = p.id AND x.project_id = t.project_id AND x.status = 'active' AND x.unassigned_at IS NULL) AS on_project
      FROM public.personnel p
      CROSS JOIN t
      LEFT JOIN public.applicants a ON a.id = p.applicant_id
      LEFT JOIN LATERAL (
        SELECT pj.name, COALESCE(ppa.unassigned_at, ppa.last_time_entry_at, ppa.assigned_at)::date AS worked_on
          FROM public.personnel_project_assignments ppa JOIN public.projects pj ON pj.id = ppa.project_id
         WHERE ppa.personnel_id = p.id
         ORDER BY ppa.assigned_at DESC NULLS LAST LIMIT 1
      ) lp ON true
     WHERE p.deleted_at IS NULL AND p.merged_into_id IS NULL
    UNION ALL
    SELECT 'applicant'::text, NULL::uuid, a.id,
           btrim(COALESCE(a.first_name, '') || ' ' || COALESCE(a.last_name, '')), a.first_name,
           public.normalize_phone(a.phone), a.consent_language,
           false, NULL::numeric,
           public.haversine_miles(a.home_lat, a.home_lng, t.lat, t.lng)::numeric,
           COALESCE(a.availability_status, 'unknown'), a.available_from,
           NULL::text, NULL::date,
           (SELECT max(x.created_at)::date FROM public.applications x WHERE x.applicant_id = a.id),
           ARRAY(SELECT ac.category_id FROM public.applicant_capabilities ac WHERE ac.applicant_id = a.id),
           ARRAY(SELECT DISTINCT lower(btrim(tp.position_label)) FROM public.applications x JOIN public.task_order_positions tp ON tp.id = x.position_id
                  WHERE x.applicant_id = a.id),
           'Applied as '::text,
           COALESCE(a.do_not_rehire, false),
           COALESCE(a.sms_opted_out, false),
           (a.sms_consent_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = a.id AND x.sms_consent)),
           EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = a.id AND x.job_posting_id = t.posting_id),
           false
      FROM public.applicants a
      CROSS JOIN t
     WHERE a.merged_into_id IS NULL AND a.status IN ('new', 'approved')
       AND NOT EXISTS (SELECT 1 FROM public.personnel p WHERE p.applicant_id = a.id AND p.deleted_at IS NULL AND p.merged_into_id IS NULL)
  ), enriched AS (
    SELECT b.*,
           GREATEST(
             (SELECT max(q.sent_at) FROM public.quick_apply_invites q WHERE q.applicant_id = b.aid AND q.job_posting_id = p_posting_id),
             (SELECT max(l.created_at) FROM public.candidate_invite_log l
               WHERE l.job_posting_id = p_posting_id AND l.status = 'sent'
                 AND ((b.pid IS NOT NULL AND l.personnel_id = b.pid) OR (b.aid IS NOT NULL AND l.applicant_id = b.aid)))
           ) AS invited_at,
           CASE
             WHEN b.roles && pc.lbls THEN b.role_prefix || (SELECT pos.position_label FROM pos WHERE pos.lbl = ANY (b.roles) ORDER BY pos.position_label LIMIT 1)
             WHEN b.cats && pc.cats THEN 'Skill: ' || (SELECT string_agg(c.name, ', ' ORDER BY c.name) FROM public.capability_categories c
                                                         WHERE c.id = ANY (pc.cats) AND c.id = ANY (b.cats))
           END AS why
      FROM base b CROSS JOIN pc
  ), flagged AS (
    SELECT e.*,
           CASE
             WHEN e.dnr THEN 'do_not_rehire'
             WHEN e.opted THEN 'opted_out'
             WHEN e.ph IS NULL OR length(e.ph) <> 10 THEN 'no_mobile'
             WHEN e.on_project THEN 'on_project'
             WHEN e.applied THEN 'already_applied'
             WHEN e.invited_at > now() - interval '7 days' THEN 'invited_recently'
           END AS hide
      FROM enriched e
  ), deduped AS (
    SELECT f.*,
           row_number() OVER (PARTITION BY f.ph ORDER BY (f.hide IS NULL) DESC, (f.kind = 'worker') DESC, f.consent DESC, COALESCE(f.pid, f.aid)) AS phone_rank
      FROM flagged f
  )
  SELECT CASE d.kind WHEN 'worker' THEN 'w:' || d.pid::text ELSE 'a:' || d.aid::text END,
         d.kind, d.pid, d.aid, d.nm, d.fn, d.ph, COALESCE(d.lang, 'en'),
         d.bench, d.rating, round(d.miles, 1), d.av, d.av_from, d.last_project, d.worked_on, d.applied_on,
         d.why, (d.why IS NOT NULL), d.consent,
         NOT EXISTS (SELECT 1 FROM public._profile_gaps_core(CASE d.kind WHEN 'worker' THEN 'personnel' ELSE 'applicant' END, COALESCE(d.pid, d.aid), p_posting_id) g
                      WHERE g.level <> 'optional'),
         COALESCE(d.hide, CASE WHEN d.phone_rank > 1 THEN 'duplicate_phone' END),
         d.invited_at
    FROM deduped d
$$;
REVOKE ALL ON FUNCTION public._invite_candidates_core(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._invite_candidates_core(uuid, uuid) TO service_role;

-- Staff list: filtered, sorted and paged on the server. Never returns a phone number (last four only).
CREATE OR REPLACE FUNCTION public.invite_candidates(
  p_posting_id uuid, p_position_id uuid DEFAULT NULL, p_filters jsonb DEFAULT '{}'::jsonb, p_sort text DEFAULT 'best',
  p_limit integer DEFAULT 40, p_offset integer DEFAULT 0, p_only_applicant_ids uuid[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  result jsonb;
  f jsonb := COALESCE(p_filters, '{}'::jsonb);
  v_who text[] := COALESCE(ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(f->'who') = 'array' THEN f->'who' ELSE '[]'::jsonb END)), '{}');
  v_av text[] := COALESCE(ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(f->'availability') = 'array' THEN f->'availability' ELSE '[]'::jsonb END)), '{}');
  v_miles numeric := NULLIF(f->>'max_miles', '')::numeric;
  v_rating numeric := NULLIF(f->>'min_rating', '')::numeric;
  v_months integer := NULLIF(f->>'worked_months', '')::integer;
  v_skill boolean := COALESCE((f->>'skill')::boolean, false);
  v_consent boolean := COALESCE((f->>'has_consent')::boolean, false);
  v_complete boolean := COALESCE((f->>'profile_complete')::boolean, false);
  v_q text := lower(NULLIF(btrim(f->>'q'), ''));
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 40), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF NOT public._is_staff_manager() THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  WITH c AS MATERIALIZED (
    SELECT * FROM public._invite_candidates_core(p_posting_id, p_position_id) x
     WHERE p_only_applicant_ids IS NULL OR x.applicant_id = ANY (p_only_applicant_ids)
  ), m AS (
    SELECT * FROM c
     WHERE c.hidden_reason IS NULL
       AND (cardinality(v_who) = 0
            OR ('past_workers' = ANY (v_who) AND c.kind = 'worker')
            OR ('applicants' = ANY (v_who) AND c.kind = 'applicant')
            OR ('bench' = ANY (v_who) AND c.on_bench))
       AND (v_miles IS NULL OR c.miles <= v_miles)
       AND (NOT v_skill OR c.skill_match)
       AND (v_rating IS NULL OR c.rating >= v_rating)
       AND (cardinality(v_av) = 0 OR c.availability_status = ANY (v_av))
       AND (v_months IS NULL OR c.last_worked_on >= (current_date - make_interval(months => v_months))::date)
       AND (NOT v_consent OR c.has_consent)
       AND (NOT v_complete OR c.profile_complete)
       AND (v_q IS NULL OR lower(c.full_name) LIKE '%' || v_q || '%')
  ), ranked AS (
    SELECT m.*, row_number() OVER (ORDER BY
             CASE WHEN p_sort = 'best' THEN (NOT m.on_bench)::int END,
             CASE WHEN p_sort IN ('best', 'rated') THEN -COALESCE(m.rating, -1) END,
             CASE WHEN p_sort IN ('best', 'nearest') THEN COALESCE(m.miles, 1000000) END,
             CASE WHEN p_sort = 'best' THEN CASE m.availability_status WHEN 'available' THEN 0 WHEN 'available_soon' THEN 1 WHEN 'unknown' THEN 2 ELSE 3 END END,
             CASE WHEN p_sort IN ('best', 'recent') THEN -COALESCE(extract(epoch FROM COALESCE(m.last_worked_on, m.last_applied_on)::timestamp), 0) END,
             m.full_name, m.key) AS rn
      FROM m
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM m),
    'can_text', (SELECT count(*) FROM m WHERE m.has_consent),
    'hidden', (SELECT COALESCE(jsonb_object_agg(h.hidden_reason, h.n), '{}'::jsonb)
                 FROM (SELECT c.hidden_reason, count(*) AS n FROM c WHERE c.hidden_reason IS NOT NULL GROUP BY 1) h),
    'keys', (SELECT COALESCE(jsonb_agg(r.key ORDER BY r.rn), '[]'::jsonb) FROM ranked r WHERE r.has_consent AND r.rn <= 1000),
    'no_consent_keys', (SELECT COALESCE(jsonb_agg(r.key ORDER BY r.rn), '[]'::jsonb) FROM ranked r WHERE NOT r.has_consent AND r.rn <= 1000),
    'rows', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'key', r.key, 'kind', r.kind, 'personnel_id', r.personnel_id, 'applicant_id', r.applicant_id, 'name', r.full_name,
               'first_name', r.first_name, 'lang', r.lang, 'on_bench', r.on_bench, 'rating', r.rating, 'miles', r.miles,
               'availability_status', r.availability_status, 'available_from', r.available_from,
               'last_project_name', r.last_project_name, 'last_worked_on', r.last_worked_on, 'last_applied_on', r.last_applied_on,
               'match_reason', r.match_reason, 'skill_match', r.skill_match, 'can_text', r.has_consent,
               'profile_complete', r.profile_complete, 'phone_last4', right(r.phone, 4), 'invited_at', r.invited_at) ORDER BY r.rn), '[]'::jsonb)
               FROM ranked r WHERE r.rn > v_offset AND r.rn <= v_offset + v_limit)
  ) INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.invite_candidates(uuid, uuid, jsonb, text, integer, integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_candidates(uuid, uuid, jsonb, text, integer, integer, uuid[]) TO authenticated, service_role;

-- Posting facts for the screen header and the message merge fields.
CREATE OR REPLACE FUNCTION public.invite_posting_meta(p_posting_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'posting_id', jp.id, 'is_open', jp.is_open, 'task_order_id', o.id, 'title', o.title, 'project_name', pr.name,
    'start_at', o.start_at, 'location', o.location_address,
    'has_coordinates', (COALESCE(o.location_lat, pr.site_lat) IS NOT NULL),
    'positions', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', tp.id, 'label', tp.position_label, 'headcount', tp.headcount,
        'open', GREATEST(0, tp.headcount - (SELECT count(*) FROM public.applications x WHERE x.position_id = tp.id AND x.status = 'approved')),
        'pay', CASE WHEN tp.show_pay_publicly THEN tp.advertised_pay_rate END) ORDER BY tp.created_at, tp.position_label)
      FROM public.task_order_positions tp WHERE tp.task_order_id = o.id), '[]'::jsonb))
    FROM public.job_postings jp JOIN public.project_task_orders o ON o.id = jp.task_order_id
    LEFT JOIN public.projects pr ON pr.id = o.project_id
   WHERE jp.id = p_posting_id AND (SELECT public._is_staff_manager())
$$;
REVOKE ALL ON FUNCTION public.invite_posting_meta(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_posting_meta(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.invite_open_postings()
RETURNS TABLE(posting_id uuid, title text, project_name text, start_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jp.id, o.title, pr.name, o.start_at
    FROM public.job_postings jp JOIN public.project_task_orders o ON o.id = jp.task_order_id
    LEFT JOIN public.projects pr ON pr.id = o.project_id
   WHERE jp.is_open AND (SELECT public._is_staff_manager())
   ORDER BY jp.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.invite_open_postings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_open_postings() TO authenticated, service_role;

-- Full phone number: admins only, one person at a time, logged.
CREATE OR REPLACE FUNCTION public.invite_candidate_phone(p_key text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_phone text; v_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF p_key !~ '^[wa]:[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'invalid key' USING ERRCODE = '22023'; END IF;
  v_id := substr(p_key, 3)::uuid;
  IF left(p_key, 1) = 'w' THEN
    SELECT public.normalize_phone(COALESCE(NULLIF(p.phone, ''), a.phone)) INTO v_phone
      FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id WHERE p.id = v_id;
  ELSE
    SELECT public.normalize_phone(a.phone) INTO v_phone FROM public.applicants a WHERE a.id = v_id;
  END IF;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT u.email FROM auth.users u WHERE u.id = auth.uid()), ''), 'candidate_phone_revealed',
          CASE left(p_key, 1) WHEN 'w' THEN 'personnel' ELSE 'applicant' END, v_id, true, '{}'::jsonb);
  RETURN v_phone;
END $$;
REVOKE ALL ON FUNCTION public.invite_candidate_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_candidate_phone(text) TO authenticated, service_role;

-- Security fix: any signed-in account (workers, vendors) could delete uploaded application files.
DROP POLICY IF EXISTS "Authenticated users can delete application files" ON storage.objects;
CREATE POLICY "Managers delete application files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'application-files' AND ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'))));