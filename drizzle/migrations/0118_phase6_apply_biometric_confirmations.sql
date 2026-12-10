-- ===== 1. Biometric consent (stored separately from the one-tap consent) =====
-- Legal note (code comment only, no UI claim): face images used to identify a person are biometric
-- identifiers under Texas CUBI (Bus. & Com. Code 503.001) and Illinois BIPA (740 ILCS 14). Consent is
-- recorded with its own timestamp + wording version; retention is reviewed 12 months after last work.
ALTER TABLE public.applicants
  ADD COLUMN IF NOT EXISTS biometric_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS biometric_consent_version text;
ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS biometric_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS biometric_consent_version text,
  ADD COLUMN IF NOT EXISTS shirt_size text,
  ADD COLUMN IF NOT EXISTS pants_waist text,
  ADD COLUMN IF NOT EXISTS pants_length text,
  ADD COLUMN IF NOT EXISTS boot_size text,
  ADD COLUMN IF NOT EXISTS own_ppe text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS gear_updated_at timestamptz;

CREATE OR REPLACE FUNCTION public.personnel_inherit_applicant_intake()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record;
BEGIN
  IF NEW.applicant_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.applicant_id IS NOT DISTINCT FROM OLD.applicant_id THEN RETURN NEW; END IF;
  SELECT * INTO a FROM public.applicants WHERE id = NEW.applicant_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  NEW.gender := coalesce(NEW.gender, a.gender);
  NEW.photo_url := coalesce(NEW.photo_url, a.photo_url);
  IF NEW.sms_consent_at IS NULL THEN NEW.sms_consent_at := a.sms_consent_at; NEW.sms_consent_version := a.sms_consent_version; END IF;
  IF NEW.photo_consent_at IS NULL THEN NEW.photo_consent_at := a.photo_consent_at; NEW.photo_consent_version := a.photo_consent_version; END IF;
  IF NEW.background_consent_at IS NULL THEN NEW.background_consent_at := a.background_consent_at; NEW.background_consent_version := a.background_consent_version; END IF;
  IF NEW.biometric_consent_at IS NULL THEN NEW.biometric_consent_at := a.biometric_consent_at; NEW.biometric_consent_version := a.biometric_consent_version; END IF;
  RETURN NEW;
END $function$;

-- Intake receipt: a photo needs the biometric consent (older clients still send photo_consent).
CREATE OR REPLACE FUNCTION public.record_applicant_intake_secure(p_application uuid, p_receipt uuid, p_intake jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE person_id uuid; i jsonb:=COALESCE(p_intake,'{}'); photo text:=i->>'photo_url';
  bio boolean:=COALESCE((i->>'biometric_consent')::boolean,false);
  pc boolean:=COALESCE((i->>'photo_consent')::boolean,false);
  sc boolean:=COALESCE((i->>'sms_consent')::boolean,false);
BEGIN
 IF octet_length(i::text)>8000 OR i->>'gender' NOT IN ('male','female') THEN RAISE EXCEPTION 'Invalid intake'; END IF;
 IF photo IS NOT NULL AND (photo !~ '^https://' OR length(photo)>2000 OR NOT (bio OR pc)) THEN RAISE EXCEPTION 'Photo consent required'; END IF;
 SELECT applicant_id INTO person_id FROM public.applications WHERE id=p_application AND intake_token=p_receipt AND coalesce(intake_receipt_at,created_at)>now()-interval '30 minutes';
 IF person_id IS NULL THEN RAISE EXCEPTION 'Invalid submission receipt' USING ERRCODE='42501'; END IF;
 UPDATE public.applicants SET
   gender=coalesce(i->>'gender',gender),
   photo_url=coalesce(photo,photo_url),
   sms_consent_at=CASE WHEN sc THEN now() ELSE sms_consent_at END,
   sms_consent_version=CASE WHEN sc THEN left(i->>'sms_version',40) ELSE sms_consent_version END,
   photo_consent_at=CASE WHEN pc OR bio THEN now() ELSE photo_consent_at END,
   photo_consent_version=CASE WHEN bio THEN left(coalesce(i->>'biometric_version',i->>'photo_version'),40) WHEN pc THEN left(i->>'photo_version',40) ELSE photo_consent_version END,
   biometric_consent_at=CASE WHEN bio THEN now() ELSE biometric_consent_at END,
   biometric_consent_version=CASE WHEN bio THEN left(i->>'biometric_version',40) ELSE biometric_consent_version END,
   consent_language=coalesce(left(i->>'language',10),consent_language),
   updated_at=now()
 WHERE id=person_id;
 RETURN true;
END $function$;

-- ===== 2. Returning applicant history: only with a verified, unconsumed phone proof =====
CREATE TABLE IF NOT EXISTS public.applicant_history_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proof_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS applicant_history_requests_proof_idx ON public.applicant_history_requests (proof_id, created_at DESC);
GRANT ALL ON public.applicant_history_requests TO service_role;
ALTER TABLE public.applicant_history_requests ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.applicant_application_history(p_proof uuid, p_phone text)
 RETURNS TABLE(title text, applied_at timestamptz, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ph text := public.normalize_phone(p_phone); n int;
BEGIN
  -- Never answers from a phone number alone: the code proof must exist, be verified in the last
  -- 30 minutes, be unconsumed and belong to this exact phone.
  IF p_proof IS NULL OR ph IS NULL OR NOT public.check_contact_proof(p_proof, 'phone', ph, 'apply') THEN
    RAISE EXCEPTION 'Verification required' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO n FROM public.applicant_history_requests r WHERE r.proof_id = p_proof AND r.created_at > now() - interval '10 minutes';
  IF n >= 10 THEN RAISE EXCEPTION 'Too many requests' USING ERRCODE = '54000'; END IF;
  INSERT INTO public.applicant_history_requests(proof_id) VALUES (p_proof);
  DELETE FROM public.applicant_history_requests r WHERE r.created_at < now() - interval '2 days';
  RETURN QUERY
    SELECT COALESCE(NULLIF(btrim(o.title), ''), 'Job')::text,
           COALESCE(a.submitted_at, a.created_at),
           (CASE
              WHEN a.status::text = 'approved' THEN 'hired'
              WHEN a.status::text = 'rejected' AND (COALESCE(a.notes, '') || ' ' || COALESCE(a.admin_message, '')) ILIKE '%posting closed%' THEN 'closed'
              WHEN a.status::text = 'rejected' THEN 'not_selected'
              WHEN NOT jp.is_open THEN 'closed'
              WHEN a.status::text IN ('reviewing', 'needs_info') OR a.contacted_at IS NOT NULL THEN 'under_review'
              ELSE 'received'
            END)::text
      FROM public.applications a
      JOIN public.applicants ap ON ap.id = a.applicant_id
      JOIN public.job_postings jp ON jp.id = a.job_posting_id
      LEFT JOIN public.project_task_orders o ON o.id = jp.task_order_id
     WHERE public.normalize_phone(ap.phone) = ph AND ap.merged_into_id IS NULL AND ap.status::text <> 'archived'
     ORDER BY COALESCE(a.submitted_at, a.created_at) DESC
     LIMIT 20;
END $function$;
REVOKE ALL ON FUNCTION public.applicant_application_history(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.applicant_application_history(uuid, text) TO anon, authenticated, service_role;

-- ===== 3. Scoring: Ready understands the new chip answers (in-place patch, guarded) =====
DO $mig$
DECLARE d text;
  a1 text := 'ELSIF v_ans ~* ''^(immediate|inmediat|de inmediato|asap|now|today|hoy)'' THEN r_pts := 10; r_reason := ''Can start immediately'';';
  a2 text := 'ELSIF v_ans ~* ''1 (week|semana)'' THEN r_pts := 5; r_reason := ''Can start within a week'';';
  a3 text := '  -- Transportation (5)';
BEGIN
  d := pg_get_functiondef('public.score_application(uuid)'::regprocedure);
  IF position(a1 in d) = 0 OR position(a2 in d) = 0 OR position(a3 in d) = 0 THEN
    RAISE EXCEPTION 'score_application: expected Ready block not found; nothing changed';
  END IF;
  d := replace(d, a1, a1 || E'\n  ELSIF v_ans ~* ''(3 days|3 d[ií]as)'' THEN r_pts := 10; r_reason := ''Can start within 3 days'';');
  d := replace(d, a2,
    'ELSIF v_ans ~ ''^\d{4}-\d{2}-\d{2}'' AND left(v_ans, 10) <= to_char(current_date + 7, ''YYYY-MM-DD'') THEN r_pts := 5; r_reason := ''Can start by '' || left(v_ans, 10);'
    || E'\n  ELSIF v_ans ~* ''((1|a|una) (week|semana))'' THEN r_pts := 5; r_reason := ''Can start within a week'';');
  d := replace(d, a3,
    E'  -- Schedule fit (2026-12 chip answers): fewer days or no long shifts lower Ready, never below 0.\n'
    || E'  v_ans := NULLIF(btrim(COALESCE(a.answers->>''long_shifts_ok'', '''')), '''');\n'
    || E'  IF v_ans ~* ''^(no|n|false)$'' THEN r_pts := greatest(0, r_pts - 3); r_reason := r_reason || ''; not OK with 12-hour shifts''; END IF;\n'
    || E'  v_ans := NULLIF(btrim(COALESCE(a.answers->>''days_per_week'', '''')), '''');\n'
    || E'  IF v_ans ~ ''^[1-7]$'' AND v_ans::int <= 3 THEN r_pts := greatest(0, r_pts - 2); r_reason := r_reason || ''; only '' || v_ans || '' days a week''; END IF;\n'
    || E'  v_ans := NULLIF(btrim(COALESCE(a.answers->>''shift_pref'', '''')), '''');\n'
    || E'  IF v_ans ~* ''^(day|night)$'' THEN r_reason := r_reason || ''; '' || lower(v_ans) || '' shift only''; END IF;\n\n'
    || a3);
  EXECUTE d;
END $mig$;

-- ===== 4. Assignment confirmations (one per location assignment; public access only through the token function) =====
ALTER TABLE public.location_assignments ADD COLUMN IF NOT EXISTS shift_choice text;
ALTER TABLE public.location_assignments DROP CONSTRAINT IF EXISTS location_assignments_shift_choice_check;
ALTER TABLE public.location_assignments ADD CONSTRAINT location_assignments_shift_choice_check CHECK (shift_choice IS NULL OR shift_choice IN ('day', 'night'));

CREATE TABLE IF NOT EXISTS public.assignment_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_assignment_id uuid NOT NULL UNIQUE REFERENCES public.location_assignments(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.project_locations(id) ON DELETE CASCADE,
  personnel_id uuid NOT NULL REFERENCES public.personnel(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  report_at timestamptz,
  expires_at timestamptz NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  sent_by uuid,
  send_count integer NOT NULL DEFAULT 1,
  opened_at timestamptz,
  received_at timestamptz,
  shift_choice text CHECK (shift_choice IS NULL OR shift_choice IN ('day', 'night')),
  needs_ride boolean,
  info_saved_at timestamptz,
  declined_at timestamptz,
  decline_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assignment_confirmations_location_idx ON public.assignment_confirmations (location_id);
CREATE INDEX IF NOT EXISTS assignment_confirmations_personnel_idx ON public.assignment_confirmations (personnel_id);
GRANT SELECT ON public.assignment_confirmations TO authenticated;
GRANT ALL ON public.assignment_confirmations TO service_role;
ALTER TABLE public.assignment_confirmations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff view assignment confirmations" ON public.assignment_confirmations;
CREATE POLICY "Staff view assignment confirmations" ON public.assignment_confirmations FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'user'::public.app_role)));

-- ===== 5. Day marks: add No-show next to Day off / Other site (never worked time, hours or billing) =====
ALTER TABLE public.location_day_resolutions DROP CONSTRAINT IF EXISTS location_day_resolutions_reason_check;
ALTER TABLE public.location_day_resolutions ADD CONSTRAINT location_day_resolutions_reason_check CHECK (reason = ANY (ARRAY['day_off'::text, 'other_site'::text, 'no_show'::text]));

-- ===== 6. Biometric photo review (flag only; deletion is an explicit admin action in the biometric-data function) =====
CREATE TABLE IF NOT EXISTS public.biometric_review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('personnel', 'applicant')),
  entity_id uuid NOT NULL,
  last_activity date,
  flagged_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid,
  resolution text CHECK (resolution IS NULL OR resolution IN ('deleted', 'kept'))
);
CREATE UNIQUE INDEX IF NOT EXISTS biometric_review_items_open_idx ON public.biometric_review_items (entity_type, entity_id) WHERE resolved_at IS NULL;
GRANT SELECT ON public.biometric_review_items TO authenticated;
GRANT ALL ON public.biometric_review_items TO service_role;
ALTER TABLE public.biometric_review_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view biometric review items" ON public.biometric_review_items;
CREATE POLICY "Admins view biometric review items" ON public.biometric_review_items FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.flag_stale_biometric_photos()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n int := 0; m int := 0; v_key text := 'biometric_review_' || to_char(now() AT TIME ZONE 'utc', 'YYYY-MM');
BEGIN
  -- Flags only. A "kept" decision is respected for 12 months before the person is flagged again.
  INSERT INTO public.biometric_review_items(entity_type, entity_id, last_activity)
  SELECT 'personnel', p.id, (SELECT max(te.entry_date) FROM public.time_entries te WHERE te.personnel_id = p.id AND te.voided_at IS NULL)
    FROM public.personnel p
   WHERE p.deleted_at IS NULL AND COALESCE(p.photo_url, '') <> '' AND p.photo_url NOT LIKE 'https://ui-avatars.com/%'
     AND p.created_at < now() - interval '12 months'
     AND NOT EXISTS (SELECT 1 FROM public.time_entries te WHERE te.personnel_id = p.id AND te.voided_at IS NULL AND te.entry_date > current_date - 365)
     AND NOT EXISTS (SELECT 1 FROM public.location_assignments la WHERE la.personnel_id = p.id AND la.status = 'active' AND (la.unassigned_at IS NULL OR la.unassigned_at > now()))
     AND NOT EXISTS (SELECT 1 FROM public.biometric_review_items b WHERE b.entity_type = 'personnel' AND b.entity_id = p.id
                      AND (b.resolved_at IS NULL OR (b.resolution = 'kept' AND b.resolved_at > now() - interval '12 months')));
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO public.biometric_review_items(entity_type, entity_id, last_activity)
  SELECT 'applicant', ap.id, (SELECT max(COALESCE(a.submitted_at, a.created_at))::date FROM public.applications a WHERE a.applicant_id = ap.id)
    FROM public.applicants ap
   WHERE COALESCE(ap.photo_url, '') <> '' AND ap.merged_into_id IS NULL
     AND ap.created_at < now() - interval '12 months'
     AND NOT EXISTS (SELECT 1 FROM public.personnel p WHERE p.applicant_id = ap.id AND p.deleted_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.applications a WHERE a.applicant_id = ap.id AND COALESCE(a.submitted_at, a.created_at) > now() - interval '12 months')
     AND NOT EXISTS (SELECT 1 FROM public.biometric_review_items b WHERE b.entity_type = 'applicant' AND b.entity_id = ap.id
                      AND (b.resolved_at IS NULL OR (b.resolution = 'kept' AND b.resolved_at > now() - interval '12 months')));
  GET DIAGNOSTICS m = ROW_COUNT;
  IF n + m > 0 THEN
    INSERT INTO public.admin_notifications(user_id, title, message, notification_type, is_read, link_url, priority, group_key, metadata)
    SELECT ur.user_id, 'Face photos due for review',
           (n + m) || ' people have had no work or applications in 12 months. Review their face photos in Settings → Recruiting.',
           'biometric_review', false, '/settings?tab=recruiting', 'low', v_key, jsonb_build_object('personnel', n, 'applicants', m)
      FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin') ur
     WHERE NOT EXISTS (SELECT 1 FROM public.admin_notifications n2 WHERE n2.user_id = ur.user_id AND n2.group_key = v_key);
  END IF;
  RETURN n + m;
END $function$;
REVOKE ALL ON FUNCTION public.flag_stale_biometric_photos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.flag_stale_biometric_photos() TO service_role;

-- ===== 7. Public company contact for the biometric privacy notice (name, phone, email only) =====
CREATE OR REPLACE FUNCTION public.public_company_contact()
 RETURNS TABLE(company_name text, phone text, email text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT c.company_name::text, NULLIF(btrim(c.phone), '')::text, NULLIF(btrim(c.email), '')::text
    FROM public.company_settings c ORDER BY c.created_at LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.public_company_contact() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_company_contact() TO anon, authenticated, service_role;