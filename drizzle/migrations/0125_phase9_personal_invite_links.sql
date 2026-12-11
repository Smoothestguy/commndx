CREATE TABLE public.candidate_invite_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL UNIQUE,
  job_posting_id uuid NOT NULL REFERENCES public.job_postings(id) ON DELETE CASCADE,
  position_id uuid,
  msg_position_id uuid,
  recipient_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('worker', 'applicant')),
  personnel_id uuid,
  applicant_id uuid,
  phone text NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'es')),
  source text NOT NULL,
  batch_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'aborted')),
  error text,
  dry_run boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  sent_at timestamptz,
  opened_at timestamptz,
  open_count integer NOT NULL DEFAULT 0,
  window_start timestamptz,
  window_count integer NOT NULL DEFAULT 0,
  used_at timestamptz,
  application_id uuid,
  CONSTRAINT candidate_invite_links_recipient_check CHECK (
    (kind = 'worker' AND personnel_id IS NOT NULL AND recipient_key = 'w:' || personnel_id::text)
    OR (kind = 'applicant' AND applicant_id IS NOT NULL AND personnel_id IS NULL AND recipient_key = 'a:' || applicant_id::text))
);
CREATE UNIQUE INDEX candidate_invite_links_batch_key ON public.candidate_invite_links (job_posting_id, recipient_key, batch_id);
CREATE INDEX candidate_invite_links_phone_idx ON public.candidate_invite_links (job_posting_id, phone, created_at DESC);
CREATE INDEX candidate_invite_links_recipient_idx ON public.candidate_invite_links (job_posting_id, recipient_key, created_at DESC);
CREATE INDEX candidate_invite_links_batch_idx ON public.candidate_invite_links (batch_id);

REVOKE ALL ON public.candidate_invite_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.candidate_invite_links TO service_role;
-- Funnel facts only: never the phone or the code fingerprint.
GRANT SELECT (id, job_posting_id, position_id, recipient_key, kind, language, batch_id, status, dry_run, created_at, sent_at, opened_at, used_at, application_id)
  ON public.candidate_invite_links TO authenticated;
ALTER TABLE public.candidate_invite_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read invite link funnel" ON public.candidate_invite_links FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)));
CREATE POLICY "Service role manages invite links" ON public.candidate_invite_links FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.candidate_invite_log ADD COLUMN IF NOT EXISTS batch_id uuid, ADD COLUMN IF NOT EXISTS link_id uuid;

-- One invite per person per posting per Send click, and never a second one to the same person or phone on
-- the same posting inside 7 days. The advisory locks make two simultaneous Send clicks queue up here.
CREATE OR REPLACE FUNCTION public._invite_link_claim(
  p_posting uuid, p_position uuid, p_msg_position uuid, p_key text, p_phone text, p_lang text, p_source text,
  p_batch uuid, p_code_hash text, p_user uuid, p_dry_run boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_kind text := CASE WHEN p_key LIKE 'w:%' THEN 'worker' ELSE 'applicant' END;
  v_id uuid := substr(p_key, 3)::uuid;
  v_new uuid;
BEGIN
  IF p_phone IS NULL OR p_phone !~ '^[0-9]{10}$' THEN RETURN jsonb_build_object('skip', 'no_mobile'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('invite:' || p_posting::text || ':' || p_key, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('invite:' || p_posting::text || ':' || p_phone, 0));
  IF EXISTS (SELECT 1 FROM public.candidate_invite_links l
              WHERE l.job_posting_id = p_posting AND l.batch_id = p_batch AND (l.recipient_key = p_key OR l.phone = p_phone)) THEN
    RETURN jsonb_build_object('skip', 'duplicate_batch');
  END IF;
  IF EXISTS (SELECT 1 FROM public.candidate_invite_links l
              WHERE l.job_posting_id = p_posting AND (l.recipient_key = p_key OR l.phone = p_phone)
                AND l.status IN ('pending', 'sent') AND l.created_at > now() - interval '7 days'
                AND (COALESCE(p_dry_run, false) OR NOT l.dry_run)) THEN
    RETURN jsonb_build_object('skip', 'invited_recently');
  END IF;
  INSERT INTO public.candidate_invite_links
    (code_hash, job_posting_id, position_id, msg_position_id, recipient_key, kind, personnel_id, applicant_id, phone, language, source, batch_id, created_by, dry_run)
  VALUES (p_code_hash, p_posting, p_position, p_msg_position, p_key, v_kind,
          CASE WHEN v_kind = 'worker' THEN v_id END, CASE WHEN v_kind = 'applicant' THEN v_id END,
          p_phone, CASE WHEN p_lang = 'es' THEN 'es' ELSE 'en' END, p_source, p_batch, p_user, COALESCE(p_dry_run, false))
  RETURNING id INTO v_new;
  RETURN jsonb_build_object('id', v_new);
END $$;
REVOKE ALL ON FUNCTION public._invite_link_claim(uuid, uuid, uuid, text, text, text, text, uuid, text, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._invite_link_claim(uuid, uuid, uuid, text, text, text, text, uuid, text, uuid, boolean) TO service_role;

-- What a person may see about one of their own applications (same words as "Your applications").
CREATE OR REPLACE FUNCTION public._invite_application_status(p_application uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'title', COALESCE(NULLIF(btrim(o.title), ''), 'Job'),
    'applied_at', COALESCE(a.submitted_at, a.created_at),
    'status', CASE
      WHEN a.status::text = 'approved' THEN 'hired'
      WHEN a.status::text = 'rejected' AND (COALESCE(a.notes, '') || ' ' || COALESCE(a.admin_message, '')) ILIKE '%posting closed%' THEN 'closed'
      WHEN a.status::text = 'rejected' THEN 'not_selected'
      WHEN NOT jp.is_open THEN 'closed'
      WHEN a.status::text IN ('reviewing', 'needs_info') OR a.contacted_at IS NOT NULL THEN 'under_review'
      ELSE 'received' END)
    FROM public.applications a
    JOIN public.job_postings jp ON jp.id = a.job_posting_id
    LEFT JOIN public.project_task_orders o ON o.id = jp.task_order_id
   WHERE a.id = p_application
$$;
REVOKE ALL ON FUNCTION public._invite_application_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._invite_application_status(uuid) TO service_role;

-- Opening a personal link. Counts the open, limits opens per link, and answers only for a delivered,
-- unexpired, unused link whose person still has the phone it was texted to.
CREATE OR REPLACE FUNCTION public._invite_link_open(p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  l public.candidate_invite_links;
  v_token text; v_open boolean;
  v_phone text; v_first text; v_app uuid;
BEGIN
  IF p_code IS NULL OR p_code !~ '^[A-Za-z0-9]{8}$' THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  UPDATE public.candidate_invite_links SET
      open_count = open_count + 1,
      opened_at = COALESCE(opened_at, now()),
      window_count = CASE WHEN window_start IS NULL OR window_start < now() - interval '1 hour' THEN 1 ELSE window_count + 1 END,
      window_start = CASE WHEN window_start IS NULL OR window_start < now() - interval '1 hour' THEN now() ELSE window_start END
    WHERE code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
    RETURNING * INTO l;
  IF NOT FOUND OR l.status <> 'sent' THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  IF l.window_count > 30 THEN RETURN jsonb_build_object('state', 'limited'); END IF;
  SELECT jp.public_token, jp.is_open INTO v_token, v_open FROM public.job_postings jp WHERE jp.id = l.job_posting_id;
  IF v_token IS NULL THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  IF l.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('state', 'used', 'posting_token', v_token, 'application', public._invite_application_status(l.application_id));
  END IF;
  IF l.expires_at < now() THEN RETURN jsonb_build_object('state', 'expired', 'posting_token', v_token); END IF;
  IF l.kind = 'worker' THEN
    SELECT public.normalize_phone(COALESCE(NULLIF(p.phone, ''), a.phone)), p.first_name INTO v_phone, v_first
      FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id
     WHERE p.id = l.personnel_id AND p.deleted_at IS NULL AND p.merged_into_id IS NULL;
  ELSE
    SELECT public.normalize_phone(a.phone), a.first_name INTO v_phone, v_first
      FROM public.applicants a WHERE a.id = l.applicant_id AND a.merged_into_id IS NULL;
  END IF;
  IF v_phone IS DISTINCT FROM l.phone THEN
    UPDATE public.candidate_invite_links SET error = 'phone_changed' WHERE id = l.id;
    RETURN jsonb_build_object('state', 'invalid', 'posting_token', v_token);
  END IF;
  -- Already applied to this posting another way: show that instead of a second application.
  SELECT x.id INTO v_app FROM public.applications x JOIN public.applicants ap ON ap.id = x.applicant_id
   WHERE x.job_posting_id = l.job_posting_id AND x.status::text <> 'rejected'
     AND ap.merged_into_id IS NULL AND public.normalize_phone(ap.phone) = l.phone
   ORDER BY x.created_at DESC LIMIT 1;
  IF v_app IS NOT NULL THEN
    RETURN jsonb_build_object('state', 'used', 'posting_token', v_token, 'application', public._invite_application_status(v_app));
  END IF;
  IF NOT v_open THEN RETURN jsonb_build_object('state', 'closed', 'posting_token', v_token); END IF;
  RETURN jsonb_build_object('state', 'valid', 'link_id', l.id, 'posting_token', v_token, 'phone', l.phone,
                            'first_name', v_first, 'position_id', l.msg_position_id);
END $$;
REVOKE ALL ON FUNCTION public._invite_link_open(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._invite_link_open(text) TO service_role;

-- The people a Send click names, straight from the same server list the screen shows, plus the position
-- each person's text should name: the one they applied or worked as when it is on this posting, else the
-- selected position, else the only open one (NULL = "several positions"). Pay only when it is public.
CREATE OR REPLACE FUNCTION public._invite_send_rows(p_posting_id uuid, p_position_id uuid, p_keys text[])
RETURNS TABLE(key text, kind text, personnel_id uuid, applicant_id uuid, full_name text, first_name text, phone text, lang text,
              on_bench boolean, miles numeric, has_consent boolean, hidden_reason text,
              msg_position_id uuid, msg_position_label text, msg_pay numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH pos AS (
    SELECT tp.id, tp.position_label, lower(btrim(tp.position_label)) AS lbl, tp.created_at,
           CASE WHEN tp.show_pay_publicly THEN tp.advertised_pay_rate END AS pay,
           GREATEST(0, tp.headcount - (SELECT count(*) FROM public.applications x WHERE x.position_id = tp.id AND x.status = 'approved')) AS open
      FROM public.task_order_positions tp JOIN public.job_postings jp ON jp.task_order_id = tp.task_order_id
     WHERE jp.id = p_posting_id
  ), fb AS (
    SELECT CASE
             WHEN p_position_id IS NOT NULL THEN p_position_id
             WHEN (SELECT count(*) FROM pos WHERE open > 0) = 1 THEN (SELECT id FROM pos WHERE open > 0)
             WHEN (SELECT count(*) FROM pos) = 1 THEN (SELECT id FROM pos)
           END AS id
  )
  SELECT c.key, c.kind, c.personnel_id, c.applicant_id, c.full_name, c.first_name, c.phone, c.lang,
         c.on_bench, c.miles, c.has_consent, c.hidden_reason,
         COALESCE(mp.id, fbp.id), COALESCE(mp.position_label, fbp.position_label),
         CASE WHEN mp.id IS NOT NULL THEN mp.pay ELSE fbp.pay END
    FROM public._invite_candidates_core(p_posting_id, p_position_id) c
    LEFT JOIN LATERAL (
      SELECT pos.id, pos.position_label, pos.pay FROM pos
       WHERE (c.personnel_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.personnel_project_assignments w
                 WHERE w.personnel_id = c.personnel_id AND lower(btrim(w.work_classification)) = pos.lbl))
          OR (c.applicant_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.applications x JOIN public.task_order_positions xp ON xp.id = x.position_id
                 WHERE x.applicant_id = c.applicant_id AND lower(btrim(xp.position_label)) = pos.lbl))
       ORDER BY (pos.id = p_position_id) DESC NULLS LAST, (pos.open > 0) DESC, pos.created_at, pos.position_label
       LIMIT 1
    ) mp ON true
    LEFT JOIN pos fbp ON fbp.id = (SELECT id FROM fb)
   WHERE c.key = ANY (p_keys)
$$;
REVOKE ALL ON FUNCTION public._invite_send_rows(uuid, uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._invite_send_rows(uuid, uuid, text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.invite_posting_meta(p_posting_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'posting_id', jp.id, 'is_open', jp.is_open, 'task_order_id', o.id, 'title', o.title, 'project_name', pr.name,
    'start_at', o.start_at, 'location', o.location_address,
    'project_city', pr.city, 'project_state', pr.state,
    'has_coordinates', (COALESCE(o.location_lat, pr.site_lat) IS NOT NULL),
    'own_coordinates', (o.location_lat IS NOT NULL AND o.location_lng IS NOT NULL),
    'positions', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', tp.id, 'label', tp.position_label, 'headcount', tp.headcount,
        'open', GREATEST(0, tp.headcount - (SELECT count(*) FROM public.applications x WHERE x.position_id = tp.id AND x.status = 'approved')),
        'pay', CASE WHEN tp.show_pay_publicly THEN tp.advertised_pay_rate END) ORDER BY tp.created_at, tp.position_label)
      FROM public.task_order_positions tp WHERE tp.task_order_id = o.id), '[]'::jsonb))
    FROM public.job_postings jp JOIN public.project_task_orders o ON o.id = jp.task_order_id
    LEFT JOIN public.projects pr ON pr.id = o.project_id
   WHERE jp.id = p_posting_id AND (SELECT public._is_staff_manager())
$function$;