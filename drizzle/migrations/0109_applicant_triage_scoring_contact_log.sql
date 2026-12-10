SET LOCAL lock_timeout = '5s';

-- 0. ITIN onboarding fix --------------------------------------------------------------------------
ALTER TABLE public.personnel_w9_forms DROP CONSTRAINT IF EXISTS personnel_w9_forms_tin_type_check;
ALTER TABLE public.personnel_w9_forms
  ADD CONSTRAINT personnel_w9_forms_tin_type_check CHECK (tin_type = ANY (ARRAY['ssn'::text, 'ein'::text, 'itin'::text]));

-- 1. Score columns --------------------------------------------------------------------------------
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS score integer,
  ADD COLUMN IF NOT EXISTS score_breakdown jsonb,
  ADD COLUMN IF NOT EXISTS scored_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_applications_posting_score ON public.applications (job_posting_id, score DESC NULLS LAST);

-- Score-only writes must not look like an edit of the application.
CREATE OR REPLACE FUNCTION public.applications_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['score','score_breakdown','scored_at','updated_at'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['score','score_breakdown','scored_at','updated_at']) THEN
    NEW.updated_at := now();
  ELSE
    NEW.updated_at := OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$fn$;
DROP TRIGGER IF EXISTS update_applications_updated_at ON public.applications;
CREATE TRIGGER update_applications_updated_at BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.applications_touch_updated_at();

-- 2. Scoring helpers ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.haversine_miles(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE WHEN lat1 IS NULL OR lng1 IS NULL OR lat2 IS NULL OR lng2 IS NULL THEN NULL ELSE
    round((3958.8 * 2 * asin(least(1, sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))))::numeric, 1) END
$fn$;

-- Reads an answer by its standard key, else by the template field whose label matches.
CREATE OR REPLACE FUNCTION public.application_answer(p_answers jsonb, p_fields jsonb, p_key text, p_label_pattern text)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE v text; fid text;
BEGIN
  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN RETURN NULL; END IF;
  v := NULLIF(btrim(p_answers->>p_key), '');
  IF v IS NOT NULL THEN RETURN v; END IF;
  IF p_fields IS NULL OR jsonb_typeof(p_fields) <> 'array' THEN RETURN NULL; END IF;
  FOR fid IN
    SELECT f->>'id' FROM jsonb_array_elements(p_fields) f
     WHERE COALESCE(f->>'label', '') ~* p_label_pattern
       AND COALESCE(f->>'type', '') NOT IN ('section', 'signature', 'file', 'address')
  LOOP
    v := NULLIF(btrim(p_answers->>fid), '');
    IF v IS NOT NULL THEN RETURN v; END IF;
  END LOOP;
  RETURN NULL;
END;
$fn$;

-- Skill categories a posting position asks for (name parts, aliases, or close spelling).
CREATE OR REPLACE FUNCTION public.position_capability_category_ids(p_label text)
RETURNS uuid[] LANGUAGE sql STABLE SET search_path = public AS $fn$
  SELECT COALESCE(array_agg(c.id), '{}'::uuid[])
    FROM public.capability_categories c
   WHERE c.is_active
     AND NULLIF(btrim(p_label), '') IS NOT NULL
     AND (
       EXISTS (
         SELECT 1
           FROM unnest(regexp_split_to_array(lower(c.name), '\s*[/:]\s*') || COALESCE(c.aliases, '{}'::text[])) AS t(term)
          WHERE length(btrim(term)) >= 4
            AND (lower(p_label) LIKE '%' || lower(btrim(term)) || '%'
                 OR (length(btrim(p_label)) >= 4 AND lower(btrim(term)) LIKE '%' || lower(btrim(p_label)) || '%'))
       )
       OR public.similarity(lower(c.name), lower(p_label)) >= 0.45
     )
$fn$;

-- 3. score_application ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.score_application(p_application_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  a record; ap record; pr record; pos record; cap record;
  v_fields jsonb; v_task_order uuid;
  site_lat double precision; site_lng double precision;
  h_lat double precision; h_lng double precision; v_geo_src text;
  v_miles numeric;
  d_pts int; d_reason text;
  s_pts int; s_reason text; s_by_pos jsonb := '{}'::jsonb; s_best int := NULL; s_best_reason text; s_best_label text;
  p_pts int; p_reason text; v_cats uuid[]; v_general uuid; v_applied text; v_pos_count int := 0;
  w_pts int := 0; w_reason text; v_worked boolean := false;
  a_pts int; a_reason text; r_pts int; r_reason text; t_pts int; t_reason text;
  v_ans text; v_total int; v_flags jsonb := '[]'::jsonb; v_breakdown jsonb;
BEGIN
  SELECT app.* INTO a FROM public.applications app WHERE app.id = p_application_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ap FROM public.applicants WHERE id = a.applicant_id;
  SELECT jp.task_order_id, t.fields INTO v_task_order, v_fields
    FROM public.job_postings jp LEFT JOIN public.application_form_templates t ON t.id = jp.form_template_id
   WHERE jp.id = a.job_posting_id;
  SELECT COALESCE(o.location_lat, p.site_lat), COALESCE(o.location_lng, p.site_lng) INTO site_lat, site_lng
    FROM public.project_task_orders o LEFT JOIN public.projects p ON p.id = o.project_id
   WHERE o.id = v_task_order;

  -- Distance (30)
  IF ap.home_lat IS NOT NULL AND ap.home_lng IS NOT NULL THEN
    h_lat := ap.home_lat; h_lng := ap.home_lng; v_geo_src := 'home address';
  ELSIF a.geo_lat IS NOT NULL AND a.geo_lng IS NOT NULL THEN
    h_lat := a.geo_lat; h_lng := a.geo_lng; v_geo_src := 'phone location when applying';
  END IF;
  IF site_lat IS NULL OR site_lng IS NULL THEN
    d_pts := 10; d_reason := 'Job site location not set';
  ELSIF h_lat IS NULL THEN
    d_pts := 10; d_reason := 'Applicant location unknown';
  ELSE
    v_miles := public.haversine_miles(h_lat, h_lng, site_lat, site_lng);
    d_pts := CASE WHEN v_miles <= 25 THEN 30 WHEN v_miles >= 150 THEN 0 ELSE round(30 * (150 - v_miles) / 125.0)::int END;
    d_reason := 'About ' || round(v_miles)::text || ' mi from the site (' || v_geo_src || ')';
  END IF;

  -- Skill match (25), per posting position
  SELECT id INTO v_general FROM public.capability_categories WHERE slug = 'general-labor';
  v_applied := lower(btrim(COALESCE(a.answers->>'position_applying_for', '')));
  FOR pos IN SELECT DISTINCT position_label FROM public.task_order_positions WHERE task_order_id = v_task_order LOOP
    v_pos_count := v_pos_count + 1;
    v_cats := public.position_capability_category_ids(pos.position_label);
    IF cardinality(v_cats) = 0 THEN
      p_pts := 12; p_reason := 'No skill category set for this position';
    ELSE
      SELECT ac.source, ac.confidence, c.name INTO cap
        FROM public.applicant_capabilities ac JOIN public.capability_categories c ON c.id = ac.category_id
       WHERE ac.applicant_id = a.applicant_id AND ac.category_id = ANY (v_cats)
       ORDER BY (ac.source <> 'ai') DESC, ac.confidence DESC NULLS LAST LIMIT 1;
      IF FOUND THEN
        IF cap.source <> 'ai' THEN
          p_pts := 25; p_reason := cap.name || ' confirmed (' || cap.source || ')';
        ELSE
          p_pts := 15 + round(7 * least(greatest(COALESCE(cap.confidence, 0.5), 0), 1))::int;
          p_reason := cap.name || ' experience found in their application (not yet confirmed)';
        END IF;
      ELSIF ap.capabilities_classified_at IS NULL THEN
        p_pts := 10; p_reason := 'Skills not reviewed yet';
      ELSIF v_general = ANY (v_cats) THEN
        p_pts := 12; p_reason := 'Entry-level role; no matching experience on file';
      ELSE
        p_pts := 3; p_reason := 'No matching skill on file';
      END IF;
    END IF;
    s_by_pos := s_by_pos || jsonb_build_object(pos.position_label, jsonb_build_object('points', p_pts, 'reason', p_reason));
    IF v_applied <> '' AND lower(btrim(pos.position_label)) = v_applied THEN
      s_pts := p_pts; s_reason := 'Applied for ' || pos.position_label || ': ' || p_reason; s_best_label := pos.position_label;
    END IF;
    IF s_best IS NULL OR p_pts > s_best THEN s_best := p_pts; s_best_reason := pos.position_label || ': ' || p_reason; END IF;
  END LOOP;
  IF v_pos_count = 0 THEN
    s_pts := 12; s_reason := 'Posting has no positions listed';
  ELSIF s_pts IS NULL THEN
    s_pts := s_best; s_reason := 'Best fit — ' || s_best_reason;
  END IF;

  -- Proven worker (20)
  SELECT p.id, p.rating,
         EXISTS (SELECT 1 FROM public.time_entries te WHERE te.personnel_id = p.id AND te.voided_at IS NULL) AS worked
    INTO pr
    FROM public.personnel p
   WHERE p.applicant_id = a.applicant_id AND p.deleted_at IS NULL
   ORDER BY p.rating DESC NULLS LAST LIMIT 1;
  v_ans := public.application_answer(a.answers, v_fields, 'prior_frg', 'worked (with|for) (fairfield|frg|us)');
  IF FOUND AND pr.id IS NOT NULL THEN
    v_worked := pr.worked OR COALESCE(pr.rating, 0) > 0;
    IF COALESCE(pr.rating, 0) >= 3 THEN w_pts := 20; w_reason := 'Worked for us, rated ' || trim(to_char(pr.rating, 'FM9.9')) || ' of 5';
    ELSIF COALESCE(pr.rating, 0) > 0 THEN w_pts := 0; w_reason := 'Worked for us, rated below 3';
    ELSIF pr.worked THEN w_pts := 12; w_reason := 'Worked for us, not rated yet';
    ELSE w_pts := 6; w_reason := 'On our roster, no shifts recorded yet';
    END IF;
  ELSIF v_ans ~* '^(yes|s[ií]|y|true)$' THEN
    w_pts := 6; w_reason := 'Says they worked with Fairfield (not verified)';
  ELSE
    w_pts := 0; w_reason := 'New to us';
  END IF;

  -- Work authorization (10)
  v_ans := public.application_answer(a.answers, v_fields, 'work_auth', 'authorized to work');
  IF v_ans IS NULL THEN a_pts := 5; a_reason := 'Work authorization not answered';
  ELSIF v_ans ~* '^(yes|s[ií]|y|true)$' THEN a_pts := 10; a_reason := 'Says they are authorized to work in the U.S.';
  ELSE a_pts := 0; a_reason := 'Says they are not authorized to work in the U.S.';
  END IF;

  -- Ready now (10)
  v_ans := public.application_answer(a.answers, v_fields, 'available_start', 'when can you start|start date|availability');
  IF ap.availability_status = 'available' THEN r_pts := 10; r_reason := 'Marked available';
  ELSIF v_ans IS NULL THEN r_pts := 5; r_reason := 'Start date not answered';
  ELSIF v_ans ~* '^(immediate|inmediat|de inmediato|asap|now|today|hoy)' THEN r_pts := 10; r_reason := 'Can start immediately';
  ELSIF v_ans ~ '^\d{4}-\d{2}-\d{2}' AND left(v_ans, 10) <= to_char(current_date + 3, 'YYYY-MM-DD') THEN r_pts := 10; r_reason := 'Can start by ' || left(v_ans, 10);
  ELSIF v_ans ~* '1 (week|semana)' THEN r_pts := 5; r_reason := 'Can start within a week';
  ELSE r_pts := 0; r_reason := 'Start: ' || left(v_ans, 40);
  END IF;

  -- Transportation (5)
  v_ans := public.application_answer(a.answers, v_fields, 'transportation', 'transportation');
  IF v_ans IS NULL THEN t_pts := 2; t_reason := 'Transportation not answered';
  ELSIF v_ans ~* '^(yes|s[ií]|y|true)$' THEN t_pts := 5; t_reason := 'Has reliable transportation';
  ELSE t_pts := 0; t_reason := 'No reliable transportation';
  END IF;

  v_total := least(100, greatest(0, d_pts + s_pts + w_pts + a_pts + r_pts + t_pts));
  IF COALESCE(ap.do_not_rehire, false) THEN
    v_total := 0; v_flags := v_flags || jsonb_build_array(jsonb_build_object('key', 'do_not_rehire', 'label', 'Do not rehire'));
  END IF;
  IF COALESCE(ap.sms_opted_out, false) THEN
    v_flags := v_flags || jsonb_build_array(jsonb_build_object('key', 'cant_text', 'label', 'Can''t text (opted out)'));
  END IF;

  v_breakdown := jsonb_build_object(
    'version', 1,
    'components', jsonb_build_array(
      jsonb_build_object('key', 'distance', 'label', 'Distance', 'points', d_pts, 'max', 30, 'reason', d_reason),
      jsonb_build_object('key', 'skill', 'label', 'Skill match', 'points', s_pts, 'max', 25, 'reason', s_reason),
      jsonb_build_object('key', 'proven', 'label', 'Proven worker', 'points', w_pts, 'max', 20, 'reason', w_reason),
      jsonb_build_object('key', 'work_auth', 'label', 'Work authorization', 'points', a_pts, 'max', 10, 'reason', a_reason),
      jsonb_build_object('key', 'ready', 'label', 'Ready now', 'points', r_pts, 'max', 10, 'reason', r_reason),
      jsonb_build_object('key', 'transportation', 'label', 'Transportation', 'points', t_pts, 'max', 5, 'reason', t_reason)),
    'skill_by_position', s_by_pos,
    'applied_position', s_best_label,
    'distance_miles', v_miles,
    'worked_for_us', v_worked,
    'flags', v_flags);

  UPDATE public.applications
     SET score = v_total, score_breakdown = v_breakdown, scored_at = now()
   WHERE id = p_application_id
     AND (score IS DISTINCT FROM v_total OR score_breakdown IS DISTINCT FROM v_breakdown);

  RETURN jsonb_build_object('score', v_total, 'breakdown', v_breakdown);
END;
$fn$;
REVOKE ALL ON FUNCTION public.score_application(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.score_application(uuid) TO service_role;

-- 4. Rescore triggers (never block the write that fired them) ---------------------------------------
CREATE OR REPLACE FUNCTION public.trg_score_application()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  BEGIN
    PERFORM public.score_application(NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'score_application failed for %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.trg_score_application() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_score_application_ins ON public.applications;
CREATE TRIGGER zz_score_application_ins AFTER INSERT ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.trg_score_application();
DROP TRIGGER IF EXISTS zz_score_application_upd ON public.applications;
CREATE TRIGGER zz_score_application_upd AFTER UPDATE OF answers, applicant_id, job_posting_id ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.trg_score_application();

CREATE OR REPLACE FUNCTION public.trg_rescore_applicant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_applicant uuid;
BEGIN
  IF TG_TABLE_NAME = 'applicants' THEN
    v_applicant := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    v_applicant := OLD.applicant_id;
  ELSE
    v_applicant := NEW.applicant_id;
  END IF;
  IF v_applicant IS NOT NULL THEN
    BEGIN
      PERFORM public.score_application(x.id) FROM public.applications x WHERE x.applicant_id = v_applicant;
      IF TG_TABLE_NAME = 'personnel' AND TG_OP = 'UPDATE' AND OLD.applicant_id IS DISTINCT FROM NEW.applicant_id AND OLD.applicant_id IS NOT NULL THEN
        PERFORM public.score_application(x.id) FROM public.applications x WHERE x.applicant_id = OLD.applicant_id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'rescore for applicant % failed: %', v_applicant, SQLERRM;
    END;
  END IF;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.trg_rescore_applicant() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_rescore_on_capability ON public.applicant_capabilities;
CREATE TRIGGER zz_rescore_on_capability AFTER INSERT OR UPDATE OR DELETE ON public.applicant_capabilities
  FOR EACH ROW EXECUTE FUNCTION public.trg_rescore_applicant();
DROP TRIGGER IF EXISTS zz_rescore_on_applicant ON public.applicants;
CREATE TRIGGER zz_rescore_on_applicant AFTER UPDATE OF home_lat, home_lng, do_not_rehire, sms_opted_out, availability_status, capabilities_classified_at ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.trg_rescore_applicant();
DROP TRIGGER IF EXISTS zz_rescore_on_personnel_ins ON public.personnel;
CREATE TRIGGER zz_rescore_on_personnel_ins AFTER INSERT ON public.personnel
  FOR EACH ROW WHEN (NEW.applicant_id IS NOT NULL) EXECUTE FUNCTION public.trg_rescore_applicant();
DROP TRIGGER IF EXISTS zz_rescore_on_personnel_upd ON public.personnel;
CREATE TRIGGER zz_rescore_on_personnel_upd AFTER UPDATE OF rating, applicant_id, deleted_at ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.trg_rescore_applicant();

CREATE OR REPLACE FUNCTION public.trg_rescore_task_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_to uuid;
BEGIN
  IF TG_TABLE_NAME = 'project_task_orders' THEN v_to := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN v_to := OLD.task_order_id;
  ELSE v_to := NEW.task_order_id;
  END IF;
  BEGIN
    PERFORM public.score_application(x.id)
       FROM public.applications x JOIN public.job_postings jp ON jp.id = x.job_posting_id
      WHERE jp.task_order_id = v_to AND x.status IN ('submitted', 'updated', 'needs_info', 'reviewing');
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'rescore for task order % failed: %', v_to, SQLERRM;
  END;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.trg_rescore_task_order() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_rescore_on_position ON public.task_order_positions;
CREATE TRIGGER zz_rescore_on_position AFTER INSERT OR UPDATE OF position_label OR DELETE ON public.task_order_positions
  FOR EACH ROW EXECUTE FUNCTION public.trg_rescore_task_order();
DROP TRIGGER IF EXISTS zz_rescore_on_task_order_site ON public.project_task_orders;
CREATE TRIGGER zz_rescore_on_task_order_site AFTER UPDATE OF location_lat, location_lng ON public.project_task_orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_rescore_task_order();

-- 5. Automatic contact log --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_applicants_contacted(p_applicant_ids uuid[], p_by uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE n integer;
BEGIN
  IF p_applicant_ids IS NULL OR cardinality(p_applicant_ids) = 0 THEN RETURN 0; END IF;
  UPDATE public.applications
     SET contacted_at = now(), contacted_by = p_by
   WHERE applicant_id = ANY (p_applicant_ids)
     AND contacted_at IS NULL
     AND status IN ('submitted', 'updated', 'needs_info', 'reviewing');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$fn$;
REVOKE ALL ON FUNCTION public.mark_applicants_contacted(uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_applicants_contacted(uuid[], uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.mark_personnel_applicant_contacted(p_personnel_id uuid, p_by uuid DEFAULT NULL)
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  SELECT public.mark_applicants_contacted(
    ARRAY(SELECT applicant_id FROM public.personnel WHERE id = p_personnel_id AND applicant_id IS NOT NULL), p_by)
$fn$;
REVOKE ALL ON FUNCTION public.mark_personnel_applicant_contacted(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_personnel_applicant_contacted(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.trg_contact_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_ids uuid[]; v_by uuid;
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'applicant_messages' THEN
      IF NEW.status = 'sent' THEN v_ids := ARRAY[NEW.applicant_id]; v_by := NEW.created_by; END IF;
    ELSIF TG_TABLE_NAME = 'quick_apply_invites' THEN
      IF NEW.sent_at IS NOT NULL THEN v_ids := ARRAY[NEW.applicant_id]; v_by := NEW.created_by; END IF;
    ELSIF TG_TABLE_NAME = 'messages' THEN
      IF NEW.recipient_type = 'applicant' AND NEW.status IN ('sent', 'delivered') THEN v_ids := ARRAY[NEW.recipient_id]; v_by := NEW.sent_by; END IF;
    ELSIF TG_TABLE_NAME = 'conversation_messages' THEN
      -- A text reply from the applicant counts as contact.
      IF NEW.sender_type = 'applicant' AND NEW.sender_id IS NOT NULL THEN v_ids := ARRAY[NEW.sender_id]; v_by := NULL; END IF;
    END IF;
    IF v_ids IS NOT NULL THEN PERFORM public.mark_applicants_contacted(v_ids, v_by); END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'contact log failed on %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.trg_contact_log() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_contact_log ON public.applicant_messages;
CREATE TRIGGER zz_contact_log AFTER INSERT OR UPDATE OF status ON public.applicant_messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_contact_log();
DROP TRIGGER IF EXISTS zz_contact_log ON public.quick_apply_invites;
CREATE TRIGGER zz_contact_log AFTER INSERT OR UPDATE OF sent_at ON public.quick_apply_invites
  FOR EACH ROW EXECUTE FUNCTION public.trg_contact_log();
DROP TRIGGER IF EXISTS zz_contact_log ON public.messages;
CREATE TRIGGER zz_contact_log AFTER INSERT OR UPDATE OF status ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_contact_log();
DROP TRIGGER IF EXISTS zz_contact_log ON public.conversation_messages;
CREATE TRIGGER zz_contact_log AFTER INSERT ON public.conversation_messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_contact_log();

-- Staff decisions count as contact.
CREATE OR REPLACE FUNCTION public.applications_status_contact()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status IN ('approved', 'needs_info', 'rejected')
     AND NEW.contacted_at IS NULL THEN
    NEW.contacted_at := now();
    NEW.contacted_by := COALESCE(NEW.contacted_by, auth.uid());
  END IF;
  RETURN NEW;
END;
$fn$;
DROP TRIGGER IF EXISTS applications_status_contact ON public.applications;
CREATE TRIGGER applications_status_contact BEFORE UPDATE OF status ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.applications_status_contact();

-- 6. Stale cleanup ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.stale_posting_summary()
RETURNS TABLE(posting_id uuid, task_order_id uuid, project_id uuid, title text, project_name text, stale_count integer, textable_count integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public._is_staff_manager() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT jp.id, o.id, o.project_id, o.title, p.name,
         count(*)::int,
         count(*) FILTER (WHERE NULLIF(btrim(ap.phone), '') IS NOT NULL AND NOT ap.sms_opted_out
                            AND (x.sms_consent IS TRUE OR ap.sms_consent_at IS NOT NULL))::int
    FROM public.job_postings jp
    JOIN public.project_task_orders o ON o.id = jp.task_order_id
    LEFT JOIN public.projects p ON p.id = o.project_id
    JOIN public.applications x ON x.job_posting_id = jp.id
    JOIN public.applicants ap ON ap.id = x.applicant_id
   WHERE NOT jp.is_open
     AND x.status IN ('submitted', 'updated', 'needs_info', 'reviewing')
     AND COALESCE(x.submitted_at, x.created_at) < now() - interval '14 days'
   GROUP BY jp.id, o.id, o.project_id, o.title, p.name
   ORDER BY count(*) DESC;
END;
$fn$;
REVOKE ALL ON FUNCTION public.stale_posting_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stale_posting_summary() TO authenticated, service_role;

-- Server-only: called by the cleanup function after it has verified the staff member.
CREATE OR REPLACE FUNCTION public.close_out_stale_applications(p_posting_id uuid, p_by uuid)
RETURNS TABLE(application_id uuid, applicant_id uuid, first_name text, phone text, can_text boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.job_postings jp WHERE jp.id = p_posting_id AND NOT jp.is_open) THEN
    RAISE EXCEPTION 'Posting must be closed before cleaning up';
  END IF;
  RETURN QUERY
  WITH closed AS (
    UPDATE public.applications x
       SET status = 'rejected',
           admin_message = 'Not selected — posting closed',
           notes = CASE WHEN NULLIF(btrim(x.notes), '') IS NULL THEN 'Not selected — posting closed'
                        ELSE x.notes || E'\n' || 'Not selected — posting closed' END,
           contacted_at = now(),
           contacted_by = p_by
     WHERE x.job_posting_id = p_posting_id
       AND x.status IN ('submitted', 'updated', 'needs_info', 'reviewing')
       AND COALESCE(x.submitted_at, x.created_at) < now() - interval '14 days'
    RETURNING x.id, x.applicant_id, x.sms_consent
  )
  SELECT c.id, c.applicant_id, ap.first_name, ap.phone,
         (NULLIF(btrim(ap.phone), '') IS NOT NULL AND NOT ap.sms_opted_out
          AND (c.sms_consent IS TRUE OR ap.sms_consent_at IS NOT NULL))
    FROM closed c JOIN public.applicants ap ON ap.id = c.applicant_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.close_out_stale_applications(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_out_stale_applications(uuid, uuid) TO service_role;

-- 7. Daily digest ----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recruiting_daily_digest()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_enabled boolean; x int; y int; z int; w int; n int := 0;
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
  IF x = 0 AND y = 0 AND z = 0 AND w = 0 THEN RETURN 0; END IF;

  INSERT INTO public.admin_notifications(user_id, title, message, notification_type, is_read, link_url, priority, group_key, metadata)
  SELECT ur.user_id, 'Recruiting digest',
         'Recruiting: ' || x || ' new in 24h, ' || y || ' scored 70+, ' || z || ' pending > 7 days, ' || w || ' postings ready to clean up',
         'recruiting_digest', false, '/staffing/applications', 'low', v_key,
         jsonb_build_object('new_24h', x, 'high_score', y, 'pending_over_7d', z, 'cleanup_postings', w)
    FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin') ur
   WHERE NOT EXISTS (SELECT 1 FROM public.admin_notifications n2 WHERE n2.user_id = ur.user_id AND n2.group_key = v_key);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$fn$;
REVOKE ALL ON FUNCTION public.recruiting_daily_digest() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recruiting_daily_digest() TO service_role;

-- 8. Backfill every existing application (updated_at preserved by the trigger above) ----------------
DO $backfill$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.applications LOOP
    PERFORM public.score_application(r.id);
  END LOOP;
END;
$backfill$;