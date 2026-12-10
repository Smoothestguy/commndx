-- ============ 1. ZIP centroid fallback ============
CREATE OR REPLACE FUNCTION public.zip_from_text(p_zip text, p_address text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT COALESCE(
    lpad(substring(COALESCE(p_zip, '') from '^\s*(\d{3,5})(?:\D|$)'), 5, '0'),
    substring(COALESCE(p_address, '') from '(?:[A-Za-z]{2}|,)\s*(\d{5})(?:-\d{4})?\s*(?:,?\s*(?:USA|US|United States))?\s*$')
  )
$$;

CREATE OR REPLACE FUNCTION public.fill_zip_centroid()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_zip text; v_old_zip text; c record;
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'applicants' THEN v_zip := public.zip_from_text(NEW.home_zip, NEW.address);
    ELSE v_zip := public.zip_from_text(NEW.zip, NEW.address);
    END IF;
    IF v_zip IS NULL THEN RETURN NEW; END IF;
    IF NEW.home_lat IS NOT NULL AND NEW.home_lng IS NOT NULL THEN
      -- Precise coordinates win. Only move an earlier ZIP-based point when the ZIP itself changed.
      IF TG_OP <> 'UPDATE' OR NEW.geocode_source IS DISTINCT FROM 'zip_centroid'
         OR NEW.home_lat IS DISTINCT FROM OLD.home_lat OR NEW.home_lng IS DISTINCT FROM OLD.home_lng THEN
        RETURN NEW;
      END IF;
      IF TG_TABLE_NAME = 'applicants' THEN v_old_zip := public.zip_from_text(OLD.home_zip, OLD.address);
      ELSE v_old_zip := public.zip_from_text(OLD.zip, OLD.address);
      END IF;
      IF v_old_zip IS NOT DISTINCT FROM v_zip THEN RETURN NEW; END IF;
    END IF;
    SELECT z.lat, z.lng INTO c FROM public.zip_centroids z WHERE z.zip = v_zip;
    IF FOUND THEN
      NEW.home_lat := c.lat; NEW.home_lng := c.lng;
      NEW.geocode_source := 'zip_centroid'; NEW.geocoded_at := now();
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'zip centroid fill failed on %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fill_zip_centroid() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_zip_centroid_fill ON public.applicants;
CREATE TRIGGER trg_zip_centroid_fill BEFORE INSERT OR UPDATE OF home_zip, address, home_lat, home_lng ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.fill_zip_centroid();
DROP TRIGGER IF EXISTS trg_zip_centroid_fill ON public.personnel;
CREATE TRIGGER trg_zip_centroid_fill BEFORE INSERT OR UPDATE OF zip, address, home_lat, home_lng ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.fill_zip_centroid();
-- A ZIP edit changes the coordinates inside the BEFORE trigger, which the column-scoped rescore trigger cannot see.
DROP TRIGGER IF EXISTS zz_rescore_on_applicant_zip ON public.applicants;
CREATE TRIGGER zz_rescore_on_applicant_zip AFTER UPDATE OF home_zip, address ON public.applicants
  FOR EACH ROW WHEN (NEW.home_lat IS DISTINCT FROM OLD.home_lat OR NEW.home_lng IS DISTINCT FROM OLD.home_lng)
  EXECUTE FUNCTION public.trg_rescore_applicant();

-- ============ 2. Availability ============
CREATE OR REPLACE FUNCTION public.stamp_availability_updated()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.availability_status IS DISTINCT FROM OLD.availability_status OR NEW.available_from IS DISTINCT FROM OLD.available_from)
     AND NEW.availability_updated_at IS NOT DISTINCT FROM OLD.availability_updated_at THEN
    NEW.availability_updated_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_stamp_availability ON public.applicants;
CREATE TRIGGER trg_stamp_availability BEFORE UPDATE OF availability_status, available_from ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.stamp_availability_updated();

CREATE OR REPLACE FUNCTION public.availability_checkin_recipients(p_applicant_ids uuid[] DEFAULT NULL)
RETURNS TABLE (applicant_id uuid, first_name text, phone text, eligible boolean, reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH base AS (
    SELECT a.id, a.first_name, a.created_at, public.normalize_phone(a.phone) AS ph,
           CASE
             WHEN public.normalize_phone(a.phone) IS NULL OR length(public.normalize_phone(a.phone)) <> 10 THEN 'no phone'
             WHEN a.do_not_rehire THEN 'do not rehire'
             WHEN a.sms_opted_out THEN 'opted out of texts'
             WHEN NOT (a.sms_consent_at IS NOT NULL
                       OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = a.id AND x.sms_consent)) THEN 'no text consent'
             WHEN a.availability_asked_at > now() - interval '14 days' THEN 'asked in the last 14 days'
           END AS why
      FROM public.applicants a
     WHERE a.status <> 'archived' AND a.merged_into_id IS NULL
       AND (p_applicant_ids IS NULL OR a.id = ANY (p_applicant_ids))
  ), ranked AS (
    SELECT b.*, row_number() OVER (PARTITION BY b.ph, (b.why IS NULL) ORDER BY b.created_at DESC, b.id) AS rn FROM base b
  )
  SELECT r.id, r.first_name, r.ph, (r.why IS NULL AND r.rn = 1),
         COALESCE(r.why, CASE WHEN r.rn > 1 THEN 'same phone as another applicant' END)
    FROM ranked r
$$;
REVOKE ALL ON FUNCTION public.availability_checkin_recipients(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.availability_checkin_recipients(uuid[]) TO service_role;

-- A 1/2/3 reply only counts for someone we asked in the last 14 days.
CREATE OR REPLACE FUNCTION public.record_availability_reply(p_phone text, p_choice int)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF p_choice NOT IN (1, 2, 3) OR public.normalize_phone(p_phone) IS NULL THEN RETURN 0; END IF;
  UPDATE public.applicants a
     SET availability_status = CASE p_choice WHEN 1 THEN 'available' WHEN 2 THEN 'available_soon' ELSE 'unavailable' END,
         available_from = CASE WHEN p_choice = 2 THEN (now() AT TIME ZONE 'America/Chicago')::date + 14 END,
         availability_updated_at = now()
   WHERE public.normalize_phone(a.phone) = public.normalize_phone(p_phone)
     AND a.availability_asked_at > now() - interval '14 days'
     AND a.status <> 'archived' AND NOT a.sms_opted_out;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.record_availability_reply(text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_availability_reply(text, int) TO service_role;

-- ============ 3. Scoring: Ready points for soon / not now; honest distance label ============
DO $do$
DECLARE d text;
  a1 text := $a$IF ap.availability_status = 'available' THEN r_pts := 10; r_reason := 'Marked available';$a$;
  a2 text := $a$v_geo_src := 'home address';$a$;
BEGIN
  d := pg_get_functiondef('public.score_application(uuid)'::regprocedure);
  IF position(a1 in d) = 0 OR position(a2 in d) = 0 THEN RAISE EXCEPTION 'score_application: expected text not found; nothing changed'; END IF;
  d := replace(d, a1, a1 || $a$
  ELSIF ap.availability_status = 'available_soon' THEN r_pts := 5; r_reason := 'Available soon' || COALESCE(' (from ' || to_char(ap.available_from, 'Mon FMDD') || ')', '');
  ELSIF ap.availability_status = 'unavailable' THEN r_pts := 0; r_reason := 'Said not available right now';$a$);
  d := replace(d, a2, $a$v_geo_src := CASE WHEN ap.geocode_source = 'zip_centroid' THEN 'ZIP code area' ELSE 'home address' END;$a$);
  EXECUTE d;
END $do$;

-- ============ 4. Ratings: auto-bench at 4+ ============
CREATE OR REPLACE FUNCTION public.apply_assignment_rating()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _avg numeric;
  _applicant uuid;
BEGIN
  SELECT avg(overall) INTO _avg
  FROM public.personnel_assignment_ratings
  WHERE personnel_id = NEW.personnel_id;

  UPDATE public.personnel SET rating = round(_avg, 2), updated_at = now()
  WHERE id = NEW.personnel_id;

  SELECT applicant_id INTO _applicant FROM public.personnel WHERE id = NEW.personnel_id;

  IF _applicant IS NOT NULL AND NEW.would_rehire = false THEN
    UPDATE public.applicants
      SET do_not_rehire = true,
          do_not_rehire_reason = COALESCE(do_not_rehire_reason, NEW.notes),
          updated_at = now()
    WHERE id = _applicant;
  END IF;

  -- Proven workers go on the bench. Never removes anyone, never benches do-not-rehire.
  IF round(_avg, 2) >= 4 THEN
    UPDATE public.personnel p SET on_bench = true
     WHERE p.id = NEW.personnel_id AND NOT COALESCE(p.on_bench, false)
       AND p.deleted_at IS NULL AND p.status <> 'do_not_hire'
       AND NOT EXISTS (SELECT 1 FROM public.applicants a WHERE a.id = p.applicant_id AND a.do_not_rehire)
       AND NOT EXISTS (SELECT 1 FROM public.personnel_assignment_ratings r WHERE r.personnel_id = p.id AND r.would_rehire = false);
  END IF;

  RETURN NEW;
END;
$function$;

-- ============ 5. Project completed stamp + 48h rate-crew reminder ============
CREATE OR REPLACE FUNCTION public.stamp_project_completed()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE was_done boolean; is_done boolean;
BEGIN
  is_done := (NEW.status = 'completed' OR NEW.stage = 'complete' OR NEW.closed_at IS NOT NULL) AND NEW.stage <> 'canceled';
  was_done := (OLD.status = 'completed' OR OLD.stage = 'complete' OR OLD.closed_at IS NOT NULL) AND OLD.stage <> 'canceled';
  IF is_done AND NOT was_done THEN NEW.completed_at := now();
  ELSIF NOT is_done THEN NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_stamp_project_completed ON public.projects;
CREATE TRIGGER trg_stamp_project_completed BEFORE UPDATE OF status, stage, closed_at ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.stamp_project_completed();

CREATE OR REPLACE FUNCTION public.crew_rating_reminders()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int := 0;
BEGIN
  INSERT INTO public.admin_notifications(user_id, title, message, notification_type, is_read, link_url, priority, group_key, related_id, metadata)
  SELECT u.user_id, 'Rate crew for ' || p.name,
         crew.n || ' crew member' || CASE WHEN crew.n = 1 THEN '' ELSE 's' END || ' on ' || p.name || ' have not been rated. It takes a minute and puts your best workers first on the next job.',
         'rate_crew', false, '/projects/' || p.id || '?rate_crew=1', 'normal', 'rate_crew_' || p.id, p.id,
         jsonb_build_object('project_id', p.id, 'crew', crew.n)
    FROM public.projects p
    CROSS JOIN LATERAL (SELECT count(DISTINCT ppa.personnel_id)::int AS n FROM public.personnel_project_assignments ppa WHERE ppa.project_id = p.id) crew
    CROSS JOIN LATERAL (
      SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
      UNION
      SELECT s.user_id FROM public.personnel s
       WHERE s.id = p.our_field_superintendent_id AND s.user_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM public.user_roles r2 WHERE r2.user_id = s.user_id AND r2.role IN ('admin', 'manager'))
    ) u
   WHERE p.deleted_at IS NULL
     AND p.completed_at < now() - interval '48 hours' AND p.completed_at >= now() - interval '72 hours'
     AND crew.n > 0
     AND NOT EXISTS (SELECT 1 FROM public.personnel_assignment_ratings r WHERE r.project_id = p.id)
     AND NOT EXISTS (SELECT 1 FROM public.admin_notifications n2 WHERE n2.user_id = u.user_id AND n2.group_key = 'rate_crew_' || p.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.crew_rating_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crew_rating_reminders() TO service_role;

-- ============ 6. Recall list ============
CREATE OR REPLACE FUNCTION public._recall_candidates_core(p_task_order_id uuid)
RETURNS TABLE (
  position_id uuid, position_label text, personnel_id uuid, applicant_id uuid, full_name text, first_name text, phone text,
  on_bench boolean, rating numeric, miles numeric, availability_status text, availability_updated_at timestamptz, available_from date,
  last_project_name text, last_worked_on date, match_reason text, can_text boolean, cant_text_reason text,
  already_applied boolean, invited_at timestamptz, rank int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH t AS (
    SELECT o.id, o.project_id, COALESCE(o.location_lat, pr.site_lat) AS lat, COALESCE(o.location_lng, pr.site_lng) AS lng,
           (SELECT jp.id FROM public.job_postings jp WHERE jp.task_order_id = o.id ORDER BY jp.created_at DESC LIMIT 1) AS posting_id
      FROM public.project_task_orders o LEFT JOIN public.projects pr ON pr.id = o.project_id
     WHERE o.id = p_task_order_id
  ), pos AS (
    SELECT tp.id, tp.position_label, public.position_capability_category_ids(tp.position_label) AS cats
      FROM public.task_order_positions tp WHERE tp.task_order_id = p_task_order_id
  ), ppl AS (
    SELECT p.id, p.applicant_id, p.first_name, btrim(p.first_name || ' ' || p.last_name) AS nm,
           COALESCE(p.on_bench, false) AS on_bench, p.rating,
           public.haversine_miles(COALESCE(p.home_lat, a.home_lat), COALESCE(p.home_lng, a.home_lng), t.lat, t.lng) AS miles,
           COALESCE(a.availability_status, 'unknown') AS av, a.availability_updated_at AS av_at, a.available_from AS av_from,
           public.normalize_phone(COALESCE(NULLIF(p.phone, ''), a.phone)) AS ph,
           COALESCE(a.sms_opted_out, false) AS opted,
           (p.sms_consent_at IS NOT NULL OR a.sms_consent_at IS NOT NULL
            OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND x.sms_consent)) AS consent,
           ARRAY(SELECT ac.category_id FROM public.applicant_capabilities ac WHERE ac.applicant_id = p.applicant_id)
             || ARRAY(SELECT DISTINCT c FROM public.personnel_capabilities pc, unnest(public.position_capability_category_ids(pc.capability)) c WHERE pc.personnel_id = p.id)
             || ARRAY(SELECT DISTINCT c FROM (SELECT DISTINCT w.work_classification FROM public.personnel_project_assignments w
                                               WHERE w.personnel_id = p.id AND w.work_classification IS NOT NULL) w2,
                                              unnest(public.position_capability_category_ids(w2.work_classification)) c) AS cats,
           ARRAY(SELECT DISTINCT lower(btrim(w.work_classification)) FROM public.personnel_project_assignments w
                  WHERE w.personnel_id = p.id AND w.work_classification IS NOT NULL) AS roles,
           lp.name AS last_project, lp.worked_on,
           (t.posting_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND x.job_posting_id = t.posting_id)) AS applied,
           (SELECT max(q.sent_at) FROM public.quick_apply_invites q WHERE q.applicant_id = p.applicant_id AND q.job_posting_id = t.posting_id) AS invited_at
      FROM public.personnel p
      CROSS JOIN t
      LEFT JOIN public.applicants a ON a.id = p.applicant_id
      LEFT JOIN LATERAL (
        SELECT pj.name, COALESCE(ppa.unassigned_at, ppa.last_time_entry_at, ppa.assigned_at)::date AS worked_on
          FROM public.personnel_project_assignments ppa JOIN public.projects pj ON pj.id = ppa.project_id
         WHERE ppa.personnel_id = p.id
         ORDER BY ppa.assigned_at DESC NULLS LAST LIMIT 1
      ) lp ON true
     WHERE p.deleted_at IS NULL AND p.merged_into_id IS NULL AND p.status <> 'do_not_hire'
       AND NOT COALESCE(a.do_not_rehire, false)
       AND NOT EXISTS (SELECT 1 FROM public.personnel_assignment_ratings r WHERE r.personnel_id = p.id AND r.would_rehire = false)
       AND NOT EXISTS (SELECT 1 FROM public.personnel_project_assignments x
                        WHERE x.personnel_id = p.id AND x.project_id = t.project_id AND x.status = 'active' AND x.unassigned_at IS NULL)
  ), matched AS (
    SELECT pos.id AS position_id, pos.position_label, ppl.*,
           CASE
             WHEN lower(btrim(pos.position_label)) = ANY (ppl.roles) THEN 'Worked as ' || pos.position_label
             WHEN ppl.cats && pos.cats THEN 'Skill: ' || (SELECT string_agg(c.name, ', ' ORDER BY c.name) FROM public.capability_categories c
                                                           WHERE c.id = ANY (pos.cats) AND c.id = ANY (ppl.cats))
             WHEN cardinality(pos.cats) = 0 THEN 'No skill category set for this position'
           END AS why
      FROM pos CROSS JOIN ppl
  )
  SELECT m.position_id, m.position_label, m.id, m.applicant_id, m.nm, m.first_name, m.ph,
         m.on_bench, m.rating, m.miles, m.av, m.av_at, m.av_from, m.last_project, m.worked_on, m.why,
         (m.ph IS NOT NULL AND length(m.ph) = 10 AND NOT m.opted AND m.consent),
         CASE WHEN m.ph IS NULL OR length(m.ph) <> 10 THEN 'No phone' WHEN m.opted THEN 'Opted out of texts' WHEN NOT m.consent THEN 'No text consent' END,
         m.applied, m.invited_at,
         row_number() OVER (PARTITION BY m.position_id ORDER BY m.on_bench DESC, m.rating DESC NULLS LAST, m.miles ASC NULLS LAST,
                            CASE m.av WHEN 'available' THEN 0 WHEN 'available_soon' THEN 1 WHEN 'unknown' THEN 2 ELSE 3 END, m.nm, m.id)::int
    FROM matched m
   WHERE m.why IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public._recall_candidates_core(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._recall_candidates_core(uuid) TO service_role;

-- Manager/admin view: same ranking, no phone numbers, top 40 per position.
CREATE OR REPLACE FUNCTION public.recall_candidates(p_task_order_id uuid)
RETURNS TABLE (
  position_id uuid, position_label text, personnel_id uuid, applicant_id uuid, full_name text,
  on_bench boolean, rating numeric, miles numeric, availability_status text, availability_updated_at timestamptz, available_from date,
  last_project_name text, last_worked_on date, match_reason text, can_text boolean, cant_text_reason text,
  already_applied boolean, invited_at timestamptz, rank int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.position_id, c.position_label, c.personnel_id, c.applicant_id, c.full_name, c.on_bench, c.rating, c.miles,
         c.availability_status, c.availability_updated_at, c.available_from, c.last_project_name, c.last_worked_on,
         c.match_reason, c.can_text, c.cant_text_reason, c.already_applied, c.invited_at, c.rank
    FROM public._recall_candidates_core(p_task_order_id) c
   WHERE c.rank <= 40
     AND (SELECT public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
$$;
REVOKE ALL ON FUNCTION public.recall_candidates(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recall_candidates(uuid) TO authenticated, service_role;

-- ============ 7. Backfills (record timestamps left untouched) ============
ALTER TABLE public.applicants DISABLE TRIGGER update_applicants_updated_at;
UPDATE public.applicants a
   SET home_lat = c.lat, home_lng = c.lng, geocode_source = 'zip_centroid', geocoded_at = now()
  FROM public.zip_centroids c
 WHERE (a.home_lat IS NULL OR a.home_lng IS NULL) AND c.zip = public.zip_from_text(a.home_zip, a.address);
ALTER TABLE public.applicants ENABLE TRIGGER update_applicants_updated_at;

ALTER TABLE public.personnel DISABLE TRIGGER update_personnel_updated_at;
UPDATE public.personnel p
   SET home_lat = c.lat, home_lng = c.lng, geocode_source = 'zip_centroid', geocoded_at = now()
  FROM public.zip_centroids c
 WHERE (p.home_lat IS NULL OR p.home_lng IS NULL) AND c.zip = public.zip_from_text(p.zip, p.address);
UPDATE public.personnel p SET on_bench = true
 WHERE p.rating >= 4 AND NOT COALESCE(p.on_bench, false) AND p.deleted_at IS NULL AND p.status <> 'do_not_hire'
   AND NOT EXISTS (SELECT 1 FROM public.applicants a WHERE a.id = p.applicant_id AND a.do_not_rehire)
   AND NOT EXISTS (SELECT 1 FROM public.personnel_assignment_ratings r WHERE r.personnel_id = p.id AND r.would_rehire = false);
ALTER TABLE public.personnel ENABLE TRIGGER update_personnel_updated_at;