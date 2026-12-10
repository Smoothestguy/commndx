-- Phase 4: position accuracy, source tracking + referrals, recruiting metrics, applicant direct text,
-- personnel text consent. Additive only.

-- ============ 1. Columns ============
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS position_id uuid REFERENCES public.task_order_positions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS referrer_personnel_id uuid REFERENCES public.personnel(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS applications_position_id_idx ON public.applications (position_id) WHERE position_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS applications_referrer_idx ON public.applications (referrer_personnel_id) WHERE referrer_personnel_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS applications_source_idx ON public.applications (source);

ALTER TABLE public.quick_apply_invites ADD COLUMN IF NOT EXISTS source text;

ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS referral_code text,
  ADD COLUMN IF NOT EXISTS sms_consent_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS sms_opted_out boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS personnel_referral_code_key ON public.personnel (referral_code) WHERE referral_code IS NOT NULL;

-- Applicant direct texts were rejected by this check.
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_recipient_type_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_recipient_type_check
  CHECK (recipient_type = ANY (ARRAY['customer'::text, 'personnel'::text, 'applicant'::text]));

-- ============ 2. Source normalisation ============
CREATE OR REPLACE FUNCTION public.normalize_application_source(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT CASE
    WHEN NULLIF(btrim(p), '') IS NULL THEN 'unknown'
    WHEN lower(btrim(p)) IN ('qr','direct','sms_invite','recall','nearby','past_workers','facebook','indeed','craigslist','referral','website','agency','jobs_text','other','unknown')
      THEN lower(btrim(p))
    ELSE 'other' END
$fn$;

-- ============ 3. Applied position ============
CREATE OR REPLACE FUNCTION public.trg_application_position()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_to uuid; v_id uuid; v_txt text; v_label text;
BEGIN
  BEGIN
    IF TG_OP = 'UPDATE'
       AND NEW.answers->>'position_id' IS NOT DISTINCT FROM OLD.answers->>'position_id'
       AND NEW.answers->>'position_applying_for' IS NOT DISTINCT FROM OLD.answers->>'position_applying_for'
       AND NEW.job_posting_id = OLD.job_posting_id THEN
      RETURN NEW;
    END IF;
    SELECT task_order_id INTO v_to FROM public.job_postings WHERE id = NEW.job_posting_id;
    v_txt := NEW.answers->>'position_id';
    IF v_txt ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT id INTO v_id FROM public.task_order_positions WHERE id = v_txt::uuid AND task_order_id = v_to;
    END IF;
    IF v_id IS NULL THEN
      v_label := lower(btrim(COALESCE(NEW.answers->>'position_applying_for', '')));
      IF v_label <> '' THEN
        SELECT id INTO v_id FROM public.task_order_positions
         WHERE task_order_id = v_to AND lower(btrim(position_label)) = v_label ORDER BY created_at, id LIMIT 1;
      END IF;
    END IF;
    IF v_id IS NOT NULL THEN NEW.position_id := v_id;
    ELSIF TG_OP = 'UPDATE' AND NEW.job_posting_id <> OLD.job_posting_id THEN NEW.position_id := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'application position lookup failed: %', SQLERRM;
  END;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.trg_application_position() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_application_position ON public.applications;
CREATE TRIGGER trg_application_position BEFORE INSERT OR UPDATE OF answers, job_posting_id ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.trg_application_position();

DROP TRIGGER IF EXISTS zz_score_application_upd ON public.applications;
CREATE TRIGGER zz_score_application_upd AFTER UPDATE OF answers, applicant_id, job_posting_id, position_id ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.trg_score_application();

-- score_application: the applied position comes from position_id first, the answer label second.
DO $do$
DECLARE d text;
  needle text := $n$v_applied := lower(btrim(COALESCE(a.answers->>'position_applying_for', '')));$n$;
  addition text := $n$
  IF a.position_id IS NOT NULL THEN
    v_applied := COALESCE((SELECT lower(btrim(tp.position_label)) FROM public.task_order_positions tp
                            WHERE tp.id = a.position_id AND tp.task_order_id = v_task_order), v_applied);
  END IF;$n$;
BEGIN
  SELECT pg_get_functiondef('public.score_application(uuid)'::regprocedure) INTO d;
  IF position(needle IN d) = 0 THEN RAISE EXCEPTION 'score_application: expected text not found, aborting'; END IF;
  IF position('a.position_id IS NOT NULL' IN d) = 0 THEN
    EXECUTE replace(d, needle, needle || addition);
  END IF;
END $do$;

-- ============ 4. Position → skill category matching ============
-- Generic words (helper, worker, laborer, assistant) only count when they are the whole label,
-- and a term contained in a longer matched term of another category is superseded by it.
CREATE OR REPLACE FUNCTION public.position_capability_category_ids(p_label text)
RETURNS uuid[] LANGUAGE sql STABLE SET search_path = public AS $fn$
  WITH l AS (
    SELECT lower(btrim(COALESCE(p_label, ''))) AS lbl,
           ARRAY['helper','helpers','worker','workers','laborer','laborers','labourer','labourers','assistant','assistants'] AS g
  ), terms AS (
    SELECT c.id, lower(btrim(t.term)) AS term
      FROM public.capability_categories c,
           unnest(regexp_split_to_array(lower(c.name), '\s*[/:]\s*') || COALESCE(c.aliases, '{}'::text[])) AS t(term)
     WHERE c.is_active
  ), m AS (
    SELECT DISTINCT t.id, t.term
      FROM terms t CROSS JOIN l
     WHERE l.lbl <> '' AND length(t.term) >= 4
       AND (
         (t.term = ANY (l.g) AND l.lbl = ANY (l.g) AND regexp_replace(l.lbl, 's$', '') = regexp_replace(t.term, 's$', ''))
         OR (NOT t.term = ANY (l.g)
             AND (l.lbl LIKE '%' || t.term || '%'
                  OR (length(l.lbl) >= 4 AND NOT l.lbl = ANY (l.g) AND t.term LIKE '%' || l.lbl || '%')))
       )
  ), kept AS (
    SELECT DISTINCT a.id FROM m a
     WHERE NOT EXISTS (
       SELECT 1 FROM m b
        WHERE b.id <> a.id AND length(b.term) > length(a.term) AND b.term LIKE '%' || a.term || '%'
          AND NOT EXISTS (SELECT 1 FROM m a2 WHERE a2.id = a.id AND NOT b.term LIKE '%' || a2.term || '%'))
    UNION
    SELECT c.id FROM public.capability_categories c CROSS JOIN l
     WHERE c.is_active AND l.lbl <> '' AND public.similarity(lower(c.name), l.lbl) >= 0.45
  )
  SELECT COALESCE(array_agg(id), '{}'::uuid[]) FROM kept
$fn$;

-- ============ 5. Attribution ============
CREATE OR REPLACE FUNCTION public.apply_application_attribution(p_application uuid, p_src text DEFAULT NULL, p_ref text DEFAULT NULL, p_agency boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE app record; v_ref uuid; v_src text;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  SELECT id, applicant_id, source, referrer_personnel_id INTO app FROM public.applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NULLIF(btrim(p_ref), '') IS NOT NULL THEN
    SELECT p.id INTO v_ref FROM public.personnel p
     WHERE p.referral_code = upper(btrim(p_ref)) AND p.deleted_at IS NULL AND p.merged_into_id IS NULL
       AND p.applicant_id IS DISTINCT FROM app.applicant_id
     LIMIT 1;
  END IF;
  v_src := public.normalize_application_source(p_src);
  IF v_src = 'unknown' THEN
    v_src := CASE WHEN v_ref IS NOT NULL THEN 'referral' WHEN p_agency THEN 'agency' ELSE 'unknown' END;
  END IF;
  -- First touch wins: a later re-submission never rewrites where the applicant first came from.
  IF (app.source = 'unknown' AND v_src <> 'unknown') OR (app.referrer_personnel_id IS NULL AND v_ref IS NOT NULL) THEN
    UPDATE public.applications
       SET source = CASE WHEN source = 'unknown' THEN v_src ELSE source END,
           referrer_personnel_id = COALESCE(referrer_personnel_id, v_ref)
     WHERE id = p_application;
  END IF;
  RETURN jsonb_build_object('source', CASE WHEN app.source = 'unknown' THEN v_src ELSE app.source END, 'referred', COALESCE(app.referrer_personnel_id, v_ref) IS NOT NULL);
END $fn$;
REVOKE ALL ON FUNCTION public.apply_application_attribution(uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_application_attribution(uuid, text, text, boolean) TO service_role;

-- A personal invite link sets the source from the invite's type once it is used.
CREATE OR REPLACE FUNCTION public.trg_invite_application_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  BEGIN
    IF NEW.application_id IS NOT NULL AND NEW.source IS NOT NULL THEN
      UPDATE public.applications SET source = public.normalize_application_source(NEW.source)
       WHERE id = NEW.application_id AND source = 'unknown';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'invite source failed: %', SQLERRM;
  END;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.trg_invite_application_source() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_invite_application_source ON public.quick_apply_invites;
CREATE TRIGGER zz_invite_application_source AFTER INSERT OR UPDATE OF application_id, source ON public.quick_apply_invites
  FOR EACH ROW EXECUTE FUNCTION public.trg_invite_application_source();

-- ============ 6. Referral codes ============
CREATE OR REPLACE FUNCTION public.gen_referral_code()
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE c text; alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; i int;
BEGIN
  LOOP
    c := '';
    FOR i IN 1..6 LOOP c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.personnel WHERE referral_code = c);
  END LOOP;
  RETURN c;
END $fn$;
REVOKE ALL ON FUNCTION public.gen_referral_code() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_personnel_referral_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.referral_code IS NULL AND NEW.status = 'active' AND NEW.deleted_at IS NULL THEN
    NEW.referral_code := public.gen_referral_code();
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.trg_personnel_referral_code() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_personnel_referral_code ON public.personnel;
CREATE TRIGGER trg_personnel_referral_code BEFORE INSERT OR UPDATE OF status ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.trg_personnel_referral_code();

-- ============ 7. Personnel text consent ============
CREATE OR REPLACE FUNCTION public.personnel_consent_request_recipients(p_ids uuid[] DEFAULT NULL)
RETURNS TABLE(personnel_id uuid, first_name text, full_name text, phone text, eligible boolean, reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH base AS (
    SELECT p.id, p.first_name, btrim(p.first_name || ' ' || p.last_name) AS nm, public.normalize_phone(p.phone) AS ph,
           p.sms_consent_at, p.sms_consent_requested_at, p.status::text AS st,
           (p.sms_opted_out OR COALESCE(a.sms_opted_out, false)
            OR EXISTS (SELECT 1 FROM public.applicants o WHERE o.sms_opted_out AND public.normalize_phone(o.phone) = public.normalize_phone(p.phone))) AS opted
      FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id
     WHERE p.deleted_at IS NULL AND p.merged_into_id IS NULL
       AND ((p_ids IS NULL AND p.status = 'active') OR p.id = ANY (p_ids))
  ), r AS (
    SELECT b.*, row_number() OVER (PARTITION BY b.ph ORDER BY b.id) AS n FROM base b
  )
  SELECT r.id, r.first_name, r.nm, r.ph,
         (r.ph IS NOT NULL AND length(r.ph) = 10 AND r.sms_consent_at IS NULL AND NOT r.opted AND r.st <> 'do_not_hire'
          AND (r.sms_consent_requested_at IS NULL OR r.sms_consent_requested_at < now() - interval '14 days') AND r.n = 1),
         CASE WHEN r.sms_consent_at IS NOT NULL THEN 'already agreed to texts'
              WHEN r.ph IS NULL OR length(r.ph) <> 10 THEN 'no mobile number'
              WHEN r.opted THEN 'opted out of texts'
              WHEN r.st = 'do_not_hire' THEN 'do not hire'
              WHEN r.sms_consent_requested_at >= now() - interval '14 days' THEN 'asked in the last 14 days'
              WHEN r.n > 1 THEN 'same number as another person' END
    FROM r
$fn$;
REVOKE ALL ON FUNCTION public.personnel_consent_request_recipients(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_consent_request_recipients(uuid[]) TO service_role;

-- YES reply within 14 days of a staff request records consent. Nothing else does.
CREATE OR REPLACE FUNCTION public.record_sms_optin_reply(p_phone text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE n int;
BEGIN
  IF public.normalize_phone(p_phone) IS NULL OR length(public.normalize_phone(p_phone)) <> 10 THEN RETURN 0; END IF;
  UPDATE public.personnel p
     SET sms_consent_at = now(), sms_consent_version = 'sms_optin_reply_v1', sms_opted_out = false
   WHERE public.normalize_phone(p.phone) = public.normalize_phone(p_phone)
     AND p.sms_consent_requested_at > now() - interval '14 days'
     AND p.sms_consent_at IS NULL
     AND p.deleted_at IS NULL AND p.merged_into_id IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION public.record_sms_optin_reply(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_sms_optin_reply(text) TO service_role;

-- STOP reply: remember the opt-out for everyone on that number.
CREATE OR REPLACE FUNCTION public.record_sms_stop(p_phone text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE n int; m int;
BEGIN
  IF public.normalize_phone(p_phone) IS NULL OR length(public.normalize_phone(p_phone)) <> 10 THEN RETURN 0; END IF;
  UPDATE public.personnel p SET sms_opted_out = true
   WHERE public.normalize_phone(p.phone) = public.normalize_phone(p_phone) AND NOT p.sms_opted_out;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE public.applicants a SET sms_opted_out = true
   WHERE public.normalize_phone(a.phone) = public.normalize_phone(p_phone) AND NOT a.sms_opted_out;
  GET DIAGNOSTICS m = ROW_COUNT;
  RETURN n + m;
END $fn$;
REVOKE ALL ON FUNCTION public.record_sms_stop(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_sms_stop(text) TO service_role;

-- True when this person or number must not be texted.
CREATE OR REPLACE FUNCTION public.sms_blocked_for(p_type text, p_id uuid, p_phone text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE WHEN NOT public._is_staff_manager() THEN true ELSE
       (p_type = 'applicant' AND EXISTS (SELECT 1 FROM public.applicants a WHERE a.id = p_id AND a.sms_opted_out))
    OR (p_type = 'personnel' AND EXISTS (SELECT 1 FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id
                                         WHERE p.id = p_id AND (p.sms_opted_out OR COALESCE(a.sms_opted_out, false))))
    OR (public.normalize_phone(p_phone) IS NOT NULL AND (
          EXISTS (SELECT 1 FROM public.applicants a WHERE a.sms_opted_out AND public.normalize_phone(a.phone) = public.normalize_phone(p_phone))
       OR EXISTS (SELECT 1 FROM public.personnel p WHERE p.sms_opted_out AND public.normalize_phone(p.phone) = public.normalize_phone(p_phone))))
  END
$fn$;
REVOKE ALL ON FUNCTION public.sms_blocked_for(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sms_blocked_for(text, uuid, text) TO authenticated, service_role;

-- Worker's own switch in the portal.
CREATE OR REPLACE FUNCTION public.set_my_sms_consent(p_on boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE n int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  UPDATE public.personnel
     SET sms_consent_at = CASE WHEN p_on THEN COALESCE(sms_consent_at, now()) END,
         sms_consent_version = CASE WHEN p_on THEN COALESCE(CASE WHEN sms_consent_at IS NOT NULL THEN sms_consent_version END, 'sms_portal_v1') END,
         sms_opted_out = NOT p_on
   WHERE user_id = auth.uid() AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END $fn$;
REVOKE ALL ON FUNCTION public.set_my_sms_consent(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_sms_consent(boolean) TO authenticated, service_role;

-- Onboarding link holder: read whether consent is already on file, or record it.
CREATE OR REPLACE FUNCTION public.onboarding_sms_consent(p_token text, p_personnel_id uuid, p_record boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE p record; a record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.personnel_onboarding_tokens t
                  WHERE t.token = p_token AND t.personnel_id = p_personnel_id AND t.used_at IS NULL AND t.expires_at > now()) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;
  SELECT id, applicant_id, phone, sms_consent_at, sms_consent_version INTO p FROM public.personnel WHERE id = p_personnel_id;
  SELECT sms_consent_at, sms_consent_version, sms_opted_out, phone INTO a FROM public.applicants WHERE id = p.applicant_id;
  IF p_record AND p.sms_consent_at IS NULL THEN
    IF a.sms_consent_at IS NOT NULL AND NOT COALESCE(a.sms_opted_out, false)
       AND public.normalize_phone(a.phone) = public.normalize_phone(p.phone) THEN
      UPDATE public.personnel SET sms_consent_at = a.sms_consent_at, sms_consent_version = a.sms_consent_version, sms_opted_out = false WHERE id = p.id;
    ELSE
      UPDATE public.personnel SET sms_consent_at = now(), sms_consent_version = 'sms_onboarding_v1', sms_opted_out = false WHERE id = p.id;
    END IF;
    RETURN jsonb_build_object('valid', true, 'on_file', true);
  END IF;
  RETURN jsonb_build_object('valid', true, 'on_file',
    p.sms_consent_at IS NOT NULL
    OR COALESCE(a.sms_consent_at IS NOT NULL AND NOT COALESCE(a.sms_opted_out, false) AND public.normalize_phone(a.phone) = public.normalize_phone(p.phone), false));
END $fn$;
REVOKE ALL ON FUNCTION public.onboarding_sms_consent(text, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.onboarding_sms_consent(text, uuid, boolean) TO anon, authenticated, service_role;

-- ============ 8. Recruiting metrics ============
CREATE OR REPLACE FUNCTION public._recruiting_metrics_core(p_project_id uuid, p_days int)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH apps AS (
    SELECT x.id, x.job_posting_id, x.applicant_id, x.status::text AS st, x.source,
           COALESCE(x.submitted_at, x.created_at) AS at,
           COALESCE(x.contacted_at, CASE WHEN x.status::text IN ('approved', 'rejected', 'needs_info') THEN x.updated_at END) AS acted_at,
           o.project_id, o.id AS task_order_id, o.title, jp.created_at AS posted_at
      FROM public.applications x
      JOIN public.job_postings jp ON jp.id = x.job_posting_id
      JOIN public.project_task_orders o ON o.id = jp.task_order_id
     WHERE (p_project_id IS NULL OR o.project_id = p_project_id)
       AND (p_days IS NULL OR COALESCE(x.submitted_at, x.created_at) > now() - make_interval(days => p_days))
  ), hired AS (
    SELECT a.id, a.job_posting_id, a.source, asg.first_day, asg.still_assigned, ts.first_shift, ts.last_shift
      FROM apps a
      JOIN LATERAL (SELECT p.id FROM public.personnel p
                     WHERE p.applicant_id = a.applicant_id AND p.deleted_at IS NULL ORDER BY p.created_at LIMIT 1) per ON true
      JOIN LATERAL (SELECT min(COALESCE(w.assigned_at, w.created_at))::date AS first_day,
                           bool_or(w.status = 'active' AND w.unassigned_at IS NULL) AS still_assigned
                      FROM public.personnel_project_assignments w
                     WHERE w.personnel_id = per.id AND w.project_id = a.project_id) asg ON asg.first_day IS NOT NULL
      LEFT JOIN LATERAL (SELECT min(te.entry_date) AS first_shift, max(te.entry_date) AS last_shift
                           FROM public.time_entries te
                          WHERE te.personnel_id = per.id AND te.project_id = a.project_id AND te.voided_at IS NULL
                            AND te.entry_date >= asg.first_day - 1) ts ON true
     WHERE a.st = 'approved'
  ), fill AS (
    SELECT s.job_posting_id, s.need,
           (SELECT z.acted_at FROM (SELECT a.acted_at, row_number() OVER (ORDER BY a.acted_at) AS n
                                      FROM apps a WHERE a.job_posting_id = s.job_posting_id AND a.st = 'approved' AND a.acted_at IS NOT NULL) z
             WHERE z.n = s.need) AS filled_at, s.posted_at
      FROM (SELECT a.job_posting_id, a.posted_at,
                   (SELECT COALESCE(sum(tp.headcount), 0)::int FROM public.task_order_positions tp WHERE tp.task_order_id = a.task_order_id) AS need
              FROM (SELECT DISTINCT job_posting_id, task_order_id, posted_at FROM apps) a) s
  ), roll AS (
    SELECT g.key, g.title,
           (SELECT jsonb_build_object(
              'applications', count(*),
              'actioned', count(*) FILTER (WHERE a.acted_at IS NOT NULL),
              'median_hours_to_first_action', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY greatest(extract(epoch FROM a.acted_at - a.at), 0) / 3600.0) FILTER (WHERE a.acted_at IS NOT NULL))::numeric, 1),
              'approved', count(*) FILTER (WHERE a.st = 'approved'),
              'approve_rate', CASE WHEN count(*) > 0 THEN round(100.0 * count(*) FILTER (WHERE a.st = 'approved') / count(*), 1) END)
              FROM apps a WHERE g.key IS NULL OR a.job_posting_id = g.key) AS a_part,
           (SELECT jsonb_build_object(
              'assigned', count(*),
              'showed', count(*) FILTER (WHERE h.first_shift IS NOT NULL),
              'show_rate', CASE WHEN count(*) > 0 THEN round(100.0 * count(*) FILTER (WHERE h.first_shift IS NOT NULL) / count(*), 1) END,
              'retention_eligible', count(*) FILTER (WHERE h.first_shift <= current_date - 30),
              'retained', count(*) FILTER (WHERE h.first_shift <= current_date - 30 AND (h.still_assigned OR h.last_shift >= h.first_shift + 30)),
              'retention_rate', CASE WHEN count(*) FILTER (WHERE h.first_shift <= current_date - 30) > 0
                 THEN round(100.0 * count(*) FILTER (WHERE h.first_shift <= current_date - 30 AND (h.still_assigned OR h.last_shift >= h.first_shift + 30))
                            / count(*) FILTER (WHERE h.first_shift <= current_date - 30), 1) END)
              FROM hired h WHERE g.key IS NULL OR h.job_posting_id = g.key) AS h_part,
           (SELECT jsonb_build_object(
              'postings', count(*),
              'postings_filled', count(*) FILTER (WHERE f.filled_at IS NOT NULL),
              'median_days_to_fill', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY greatest(extract(epoch FROM f.filled_at - f.posted_at), 0) / 86400.0) FILTER (WHERE f.filled_at IS NOT NULL))::numeric, 1))
              FROM fill f WHERE (g.key IS NULL OR f.job_posting_id = g.key) AND f.need > 0) AS f_part
      FROM (SELECT NULL::uuid AS key, NULL::text AS title
            UNION ALL
            SELECT a.job_posting_id, min(a.title) FROM apps a WHERE p_project_id IS NOT NULL GROUP BY a.job_posting_id) g
  )
  SELECT jsonb_build_object(
    'overall', (SELECT r.a_part || r.h_part || r.f_part FROM roll r WHERE r.key IS NULL),
    'postings', COALESCE((SELECT jsonb_agg(jsonb_build_object('posting_id', r.key, 'title', r.title) || r.a_part || r.h_part || r.f_part
                                           ORDER BY (r.a_part->>'applications')::int DESC) FROM roll r WHERE r.key IS NOT NULL), '[]'::jsonb),
    'by_source', COALESCE((SELECT jsonb_agg(q.s ORDER BY (q.s->>'applications')::int DESC) FROM (
        SELECT jsonb_build_object(
                 'source', a.source, 'applications', count(*),
                 'approved', count(*) FILTER (WHERE a.st = 'approved'),
                 'approve_rate', round(100.0 * count(*) FILTER (WHERE a.st = 'approved') / count(*), 1),
                 'assigned', (SELECT count(*) FROM hired h WHERE h.source = a.source),
                 'showed', (SELECT count(*) FROM hired h WHERE h.source = a.source AND h.first_shift IS NOT NULL)) AS s
          FROM apps a WHERE a.source <> 'unknown' GROUP BY a.source) q), '[]'::jsonb),
    'unknown_source', (SELECT count(*) FROM apps a WHERE a.source = 'unknown'))
$fn$;
REVOKE ALL ON FUNCTION public._recruiting_metrics_core(uuid, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._recruiting_metrics_core(uuid, int) TO service_role;

CREATE OR REPLACE FUNCTION public.recruiting_metrics(p_project_id uuid DEFAULT NULL, p_days int DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public._is_staff_manager() THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  RETURN public._recruiting_metrics_core(p_project_id, CASE WHEN p_days IS NOT NULL THEN least(greatest(p_days, 1), 730) END);
END $fn$;
REVOKE ALL ON FUNCTION public.recruiting_metrics(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recruiting_metrics(uuid, int) TO authenticated, service_role;

-- ============ 9. Backfills (no updated_at changes) ============
ALTER TABLE public.applications DISABLE TRIGGER update_applications_updated_at;
UPDATE public.applications a
   SET position_id = p.id
  FROM public.job_postings jp, public.task_order_positions p
 WHERE jp.id = a.job_posting_id AND p.task_order_id = jp.task_order_id
   AND a.position_id IS NULL
   AND NULLIF(btrim(a.answers->>'position_applying_for'), '') IS NOT NULL
   AND lower(btrim(p.position_label)) = lower(btrim(a.answers->>'position_applying_for'));
ALTER TABLE public.applications ENABLE TRIGGER update_applications_updated_at;

ALTER TABLE public.personnel DISABLE TRIGGER update_personnel_updated_at;
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.personnel WHERE referral_code IS NULL AND status = 'active' AND deleted_at IS NULL AND merged_into_id IS NULL LOOP
    UPDATE public.personnel SET referral_code = public.gen_referral_code() WHERE id = r.id;
  END LOOP;
END $do$;
-- Consent the same person already gave as an applicant, for the same mobile number.
UPDATE public.personnel p
   SET sms_consent_at = a.sms_consent_at, sms_consent_version = a.sms_consent_version
  FROM public.applicants a
 WHERE a.id = p.applicant_id AND p.sms_consent_at IS NULL AND p.deleted_at IS NULL
   AND a.sms_consent_at IS NOT NULL AND NOT a.sms_opted_out
   AND public.normalize_phone(p.phone) IS NOT NULL
   AND public.normalize_phone(p.phone) = public.normalize_phone(a.phone);
ALTER TABLE public.personnel ENABLE TRIGGER update_personnel_updated_at;

-- Rescore everything with the corrected matcher and position ids (score-only writes keep updated_at).
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.applications LOOP
    PERFORM public.score_application(r.id);
  END LOOP;
END $do$;