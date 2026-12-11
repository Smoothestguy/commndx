-- Onboarding progress saved on the server. Reached only through the functions below, which apply the same
-- phone-code device rule as onboarding_link_open; SSN/ITIN/bank/EIN/DOB are stored encrypted with the same key as the
-- final submit and are never returned (only the last four digits); signatures are kept here until the final submit.
CREATE TABLE public.onboarding_drafts (
  personnel_id uuid PRIMARY KEY REFERENCES public.personnel(id) ON DELETE CASCADE,
  token_id uuid REFERENCES public.personnel_onboarding_tokens(id) ON DELETE SET NULL,
  step integer NOT NULL DEFAULT 1,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  dob_encrypted bytea,
  ssn_encrypted bytea, ssn_last4 text,
  itin_encrypted bytea, itin_last4 text,
  bank_routing_encrypted bytea, bank_routing_last4 text,
  bank_account_encrypted bytea, bank_account_last4 text,
  ein_encrypted bytea, ein_last4 text,
  dd_signature text, dd_signed_at timestamptz,
  w9_signature text, w9_signed_at timestamptz,
  ica_signature text, ica_signed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX onboarding_drafts_updated_at_idx ON public.onboarding_drafts (updated_at);
CREATE INDEX onboarding_drafts_token_id_idx ON public.onboarding_drafts (token_id);
ALTER TABLE public.onboarding_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.onboarding_drafts FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.onboarding_drafts IS 'Unfinished onboarding answers, one row per person. No direct access: read and written only by the onboarding_draft_* functions after the phone-code device check.';

-- Who this link + device may save for; NULL when the link is not live or the device has not passed the code step.
CREATE FUNCTION public._onboarding_draft_person(p_token text, p_devices text[])
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v jsonb := public.validate_onboarding_token(p_token); v_phone text; v_email text;
BEGIN
  IF v->>'status' IS DISTINCT FROM 'valid' THEN RETURN NULL; END IF;
  IF auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) THEN
    RETURN (v->'token'->>'personnel_id')::uuid;
  END IF;
  v_phone := public.normalize_phone(v->'personnel'->>'phone');
  IF v_phone IS NOT NULL AND v_phone !~ '^[0-9]{10}$' THEN v_phone := NULL; END IF;
  v_email := lower(btrim(COALESCE(v->'personnel'->>'email', '')));
  IF v_email = '' OR v_email LIKE '%@no-email.%' OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN v_email := NULL; END IF;
  IF public._link_device_ok(array_remove(ARRAY[v_phone, v_email], NULL), p_devices) THEN RETURN (v->'token'->>'personnel_id')::uuid; END IF;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public._onboarding_draft_person(text, text[]) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.onboarding_draft_save(p_token text, p_devices text[], p_step integer, p_answers jsonb,
  p_secret jsonb DEFAULT '{}'::jsonb, p_signatures jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  v_person uuid := public._onboarding_draft_person(p_token, p_devices);
  v_answers jsonb; v_now timestamptz := clock_timestamp(); v text; k text;
BEGIN
  IF v_person IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_allowed'); END IF;
  -- Sensitive values and signatures never live in the plain answers, whatever the browser sends.
  v_answers := COALESCE(p_answers, '{}'::jsonb);
  IF jsonb_typeof(v_answers) <> 'object' THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_answers'); END IF;
  v_answers := v_answers - ARRAY['ssn_full','ssn','itin','bank_routing_number','bank_account_number','tax_ein','date_of_birth','direct_deposit_signature','w9_signature','ica_signature'];
  IF length(v_answers::text) > 120000 THEN RETURN jsonb_build_object('ok', false, 'error', 'too_large'); END IF;

  DELETE FROM public.onboarding_drafts WHERE updated_at < now() - interval '30 days';

  INSERT INTO public.onboarding_drafts (personnel_id, token_id, step, answers, updated_at)
  VALUES (v_person, (SELECT id FROM public.personnel_onboarding_tokens WHERE token = p_token LIMIT 1), GREATEST(1, LEAST(8, COALESCE(p_step, 1))), v_answers, v_now)
  ON CONFLICT (personnel_id) DO UPDATE SET token_id = EXCLUDED.token_id, step = EXCLUDED.step, answers = EXCLUDED.answers, updated_at = EXCLUDED.updated_at;

  -- Only the keys sent are touched: an empty value clears, a well-formed value is encrypted, anything else is ignored.
  IF jsonb_typeof(COALESCE(p_secret, '{}'::jsonb)) = 'object' THEN
    IF p_secret ? 'dob' THEN
      v := btrim(COALESCE(p_secret->>'dob', ''));
      IF v = '' THEN UPDATE public.onboarding_drafts SET dob_encrypted = NULL WHERE personnel_id = v_person;
      ELSIF v ~ '^\d{4}-\d{2}-\d{2}$' THEN UPDATE public.onboarding_drafts SET dob_encrypted = private.encrypt_sensitive(v) WHERE personnel_id = v_person; END IF;
    END IF;
    IF p_secret ? 'ssn' THEN
      v := btrim(COALESCE(p_secret->>'ssn', ''));
      IF v = '' THEN UPDATE public.onboarding_drafts SET ssn_encrypted = NULL, ssn_last4 = NULL WHERE personnel_id = v_person;
      ELSIF v ~ '^\d{9}$' THEN UPDATE public.onboarding_drafts SET ssn_encrypted = private.encrypt_sensitive(v), ssn_last4 = right(v, 4) WHERE personnel_id = v_person; END IF;
    END IF;
    IF p_secret ? 'itin' THEN
      v := btrim(COALESCE(p_secret->>'itin', ''));
      IF v = '' THEN UPDATE public.onboarding_drafts SET itin_encrypted = NULL, itin_last4 = NULL WHERE personnel_id = v_person;
      ELSIF v ~ '^9\d{8}$' THEN UPDATE public.onboarding_drafts SET itin_encrypted = private.encrypt_sensitive(v), itin_last4 = right(v, 4) WHERE personnel_id = v_person; END IF;
    END IF;
    IF p_secret ? 'routing' THEN
      v := btrim(COALESCE(p_secret->>'routing', ''));
      IF v = '' THEN UPDATE public.onboarding_drafts SET bank_routing_encrypted = NULL, bank_routing_last4 = NULL WHERE personnel_id = v_person;
      ELSIF v ~ '^\d{9}$' THEN UPDATE public.onboarding_drafts SET bank_routing_encrypted = private.encrypt_sensitive(v), bank_routing_last4 = right(v, 4) WHERE personnel_id = v_person; END IF;
    END IF;
    IF p_secret ? 'account' THEN
      v := btrim(COALESCE(p_secret->>'account', ''));
      IF v = '' THEN UPDATE public.onboarding_drafts SET bank_account_encrypted = NULL, bank_account_last4 = NULL WHERE personnel_id = v_person;
      ELSIF v ~ '^\d{4,17}$' THEN UPDATE public.onboarding_drafts SET bank_account_encrypted = private.encrypt_sensitive(v), bank_account_last4 = right(v, 4) WHERE personnel_id = v_person; END IF;
    END IF;
    IF p_secret ? 'ein' THEN
      v := btrim(COALESCE(p_secret->>'ein', ''));
      IF v = '' THEN UPDATE public.onboarding_drafts SET ein_encrypted = NULL, ein_last4 = NULL WHERE personnel_id = v_person;
      ELSIF v ~ '^[0-9-]{9,11}$' THEN UPDATE public.onboarding_drafts SET ein_encrypted = private.encrypt_sensitive(v), ein_last4 = right(regexp_replace(v, '\D', '', 'g'), 4) WHERE personnel_id = v_person; END IF;
    END IF;
  END IF;

  IF jsonb_typeof(COALESCE(p_signatures, '{}'::jsonb)) = 'object' THEN
    FOREACH k IN ARRAY ARRAY['dd','w9','ica'] LOOP
      IF p_signatures ? k THEN
        v := COALESCE(p_signatures->>k, '');
        IF v = '' THEN
          EXECUTE format('UPDATE public.onboarding_drafts SET %I = NULL, %I = NULL WHERE personnel_id = $1', k || '_signature', k || '_signed_at') USING v_person;
        ELSIF v LIKE 'data:image/%' AND length(v) <= 1500000 THEN
          EXECUTE format('UPDATE public.onboarding_drafts SET %I = $2, %I = $3 WHERE personnel_id = $1', k || '_signature', k || '_signed_at') USING v_person, v, v_now;
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('ok', true, 'saved_at', v_now);
END $fn$;

CREATE FUNCTION public.onboarding_draft_get(p_token text, p_devices text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_person uuid := public._onboarding_draft_person(p_token, p_devices); d public.onboarding_drafts%ROWTYPE;
BEGIN
  IF v_person IS NULL THEN RETURN NULL; END IF;
  DELETE FROM public.onboarding_drafts WHERE updated_at < now() - interval '30 days';
  SELECT * INTO d FROM public.onboarding_drafts WHERE personnel_id = v_person;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'step', d.step, 'answers', d.answers, 'saved_at', d.updated_at,
    'dob', private.decrypt_sensitive(d.dob_encrypted),
    'saved', jsonb_strip_nulls(jsonb_build_object('ssn', d.ssn_last4, 'itin', d.itin_last4, 'routing', d.bank_routing_last4, 'account', d.bank_account_last4, 'ein', d.ein_last4)),
    'signed', jsonb_strip_nulls(jsonb_build_object('dd', d.dd_signed_at, 'w9', d.w9_signed_at, 'ica', d.ica_signed_at)));
END $fn$;

CREATE FUNCTION public.onboarding_draft_clear(p_token text, p_devices text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_person uuid := public._onboarding_draft_person(p_token, p_devices);
BEGIN
  IF v_person IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_allowed'); END IF;
  DELETE FROM public.onboarding_drafts WHERE personnel_id = v_person;
  RETURN jsonb_build_object('ok', true);
END $fn$;

-- Final submit for a resumed form: values the worker did not retype come from the saved draft, decrypted here and
-- handed straight to the existing submit, which repeats the token and device checks before using anything.
CREATE FUNCTION public.complete_personnel_onboarding_saved(p_args jsonb, p_devices text[], p_use_saved text[] DEFAULT '{}'::text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  a jsonb := COALESCE(p_args, '{}'::jsonb);
  u text[] := COALESCE(p_use_saved, '{}'::text[]);
  v_person uuid := public._onboarding_draft_person(a->>'p_token', p_devices);
  d public.onboarding_drafts%ROWTYPE;
BEGIN
  IF v_person IS NULL OR v_person IS DISTINCT FROM NULLIF(a->>'p_personnel_id', '')::uuid THEN
    RETURN jsonb_build_object('success', false, 'code', 'device_required',
      'error', 'For your security, enter the code we send you before finishing. Reload this page to get a new code.');
  END IF;
  SELECT * INTO d FROM public.onboarding_drafts WHERE personnel_id = v_person;
  RETURN public.complete_personnel_onboarding(
    p_token := a->>'p_token', p_personnel_id := v_person,
    p_first_name := a->>'p_first_name', p_last_name := a->>'p_last_name', p_email := a->>'p_email', p_phone := a->>'p_phone',
    p_date_of_birth := NULLIF(a->>'p_date_of_birth', '')::date, p_photo_url := a->>'p_photo_url',
    p_address := a->>'p_address', p_city := a->>'p_city', p_state := a->>'p_state', p_zip := a->>'p_zip',
    p_ssn_full := COALESCE(NULLIF(a->>'p_ssn_full', ''), CASE WHEN 'ssn' = ANY (u) THEN private.decrypt_sensitive(d.ssn_encrypted) END),
    p_citizenship_status := a->>'p_citizenship_status', p_immigration_status := a->>'p_immigration_status',
    p_emergency_contacts := COALESCE(a->'p_emergency_contacts', '[]'::jsonb),
    p_bank_name := a->>'p_bank_name', p_bank_account_type := a->>'p_bank_account_type',
    p_bank_routing_number := COALESCE(NULLIF(a->>'p_bank_routing_number', ''), CASE WHEN 'routing' = ANY (u) THEN private.decrypt_sensitive(d.bank_routing_encrypted) END),
    p_bank_account_number := COALESCE(NULLIF(a->>'p_bank_account_number', ''), CASE WHEN 'account' = ANY (u) THEN private.decrypt_sensitive(d.bank_account_encrypted) END),
    p_direct_deposit_signature := COALESCE(NULLIF(a->>'p_direct_deposit_signature', ''), CASE WHEN 'dd' = ANY (u) THEN d.dd_signature END),
    p_tax_classification := a->>'p_tax_classification',
    p_tax_ein := COALESCE(NULLIF(a->>'p_tax_ein', ''), CASE WHEN 'ein' = ANY (u) THEN private.decrypt_sensitive(d.ein_encrypted) END),
    p_tax_business_name := a->>'p_tax_business_name',
    p_w9_signature := COALESCE(NULLIF(a->>'p_w9_signature', ''), CASE WHEN 'w9' = ANY (u) THEN d.w9_signature END),
    p_w9_certification := COALESCE((a->>'p_w9_certification')::boolean, false),
    p_ica_signature := COALESCE(NULLIF(a->>'p_ica_signature', ''), CASE WHEN 'ica' = ANY (u) THEN d.ica_signature END),
    p_documents := COALESCE(a->'p_documents', '[]'::jsonb),
    p_itin := COALESCE(NULLIF(a->>'p_itin', ''), CASE WHEN 'itin' = ANY (u) THEN private.decrypt_sensitive(d.itin_encrypted) END),
    p_devices := p_devices);
END $fn$;

REVOKE ALL ON FUNCTION public.onboarding_draft_save(text, text[], integer, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.onboarding_draft_get(text, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.onboarding_draft_clear(text, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_personnel_onboarding_saved(jsonb, text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.onboarding_draft_save(text, text[], integer, jsonb, jsonb, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.onboarding_draft_get(text, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.onboarding_draft_clear(text, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_personnel_onboarding_saved(jsonb, text[], text[]) TO anon, authenticated;

-- A finished onboarding (by any path) removes the saved progress.
CREATE FUNCTION public.drop_onboarding_draft_when_done() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.onboarding_status = 'completed' AND OLD.onboarding_status IS DISTINCT FROM 'completed' THEN
    DELETE FROM public.onboarding_drafts WHERE personnel_id = NEW.id;
  END IF;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.drop_onboarding_draft_when_done() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_drop_onboarding_draft_when_done AFTER UPDATE OF onboarding_status ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.drop_onboarding_draft_when_done();

-- The "stuck in onboarding" watcher line now names the step where the person stopped.
CREATE OR REPLACE FUNCTION public.ai_watch_scan(p_test boolean DEFAULT false)
 RETURNS TABLE(issue_key text, kind text, summary text, link text, personnel_id uuid, once boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Onboarding codes that could not be sent (last 24 hours), one line per person.
  SELECT 'code_fail:' || p.id, 'onboarding_code',
         btrim(p.first_name || ' ' || p.last_name) || ' could not get an onboarding code ' || count(*) || CASE WHEN count(*) = 1 THEN ' time' ELSE ' times' END
           || ' in the last 24 hours (' || string_agg(DISTINCT replace(f.reason, '_', ' '), ', ') || ').' || CASE WHEN count(*) >= 2 THEN ' Repeated: call them.' ELSE '' END,
         '/personnel/' || p.id, p.id, false
    FROM public.onboarding_code_failures f JOIN public.personnel p ON p.id = f.personnel_id
   WHERE f.created_at > now() - interval '24 hours' AND (p.first_name LIKE 'ZZ TEST%') = p_test
   GROUP BY p.id, p.first_name, p.last_name
  UNION ALL
  -- Opened the onboarding link more than 24 hours ago and still not finished.
  SELECT 'onb_stuck:' || p.id, 'onboarding_stuck',
         btrim(p.first_name || ' ' || p.last_name) || ' opened onboarding ' || to_char(min(t.first_opened_at) AT TIME ZONE 'America/Chicago', 'Mon FMDD') || ' and has not finished.'
           || COALESCE(' Stopped at step ' || max(d.step) || ' of 8: ' || (ARRAY['Personal Info','Address','Work Authorization','Direct Deposit','W-9 Tax Form','Contractor Agreement','Emergency Contacts','Review & Submit'])[max(d.step)]
                       || ' (last saved ' || to_char(max(d.updated_at) AT TIME ZONE 'America/Chicago', 'Mon FMDD') || ').', ''),
         '/personnel/' || p.id, p.id, false
    FROM public.personnel_onboarding_tokens t JOIN public.personnel p ON p.id = t.personnel_id
    LEFT JOIN public.onboarding_drafts d ON d.personnel_id = p.id
   WHERE t.first_opened_at BETWEEN now() - interval '14 days' AND now() - interval '24 hours'
     AND t.used_at IS NULL AND t.revoked_at IS NULL AND t.expires_at > now()
     AND COALESCE(p.onboarding_status, '') <> 'completed' AND p.status = 'active' AND p.merged_into_id IS NULL AND p.employer_customer_id IS NULL
     AND (p.first_name LIKE 'ZZ TEST%') = p_test
   GROUP BY p.id, p.first_name, p.last_name
  UNION ALL
  -- First-day check-in: deadline passed without an answer.
  SELECT 'checkin_miss:' || c.id, 'no_show',
         btrim(p.first_name || ' ' || p.last_name) || ' did not check in for the first day at ' || l.name || '.',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_checkins c JOIN public.personnel p ON p.id = c.personnel_id JOIN public.project_locations l ON l.id = c.location_id
   WHERE c.deadline_at < now() AND c.start_at > now() - interval '24 hours' AND c.checked_in_at IS NULL AND c.kept_at IS NULL
     AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Left, but expects to arrive after the report time.
  SELECT 'late:' || a.id, 'late',
         btrim(p.first_name || ' ' || p.last_name) || ' is running late to ' || l.name || ' (expected ' || to_char(a.eta_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'HH24MI') || ', report time ' || to_char(a.report_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'HH24MI') || ').',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_arrivals a JOIN public.personnel p ON p.id = a.personnel_id JOIN public.project_locations l ON l.id = a.location_id
   WHERE a.departed_at IS NOT NULL AND a.arrived_at IS NULL AND a.eta_at > a.report_at AND a.report_at > now() - interval '12 hours'
     AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Should have left by now and has not.
  SELECT 'not_left:' || a.id, 'not_left',
         btrim(p.first_name || ' ' || p.last_name) || ' has not left yet for ' || l.name || ' (report time ' || to_char(a.report_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'HH24MI') || ').',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_arrivals a JOIN public.personnel p ON p.id = a.personnel_id JOIN public.project_locations l ON l.id = a.location_id
   WHERE a.leave_by_at IS NOT NULL AND a.leave_by_at + interval '15 minutes' < now() AND a.departed_at IS NULL AND a.arrived_at IS NULL
     AND a.report_at > now() - interval '2 hours' AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Report time passed 30+ minutes ago with no departure and no arrival.
  SELECT 'no_show:' || a.id, 'no_show',
         btrim(p.first_name || ' ' || p.last_name) || ' has not left or arrived at ' || l.name || ', more than 30 minutes after report time.',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_arrivals a JOIN public.personnel p ON p.id = a.personnel_id JOIN public.project_locations l ON l.id = a.location_id
   WHERE a.report_at BETWEEN now() - interval '12 hours' AND now() - interval '30 minutes' AND a.departed_at IS NULL AND a.arrived_at IS NULL
     AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Worker texts and emails that were not delivered.
  SELECT 'wm_fail:' || m.id, 'message_failed',
         btrim(p.first_name || ' ' || p.last_name) || ': a ' || CASE m.channel WHEN 'sms' THEN 'text' ELSE COALESCE(m.channel, 'message') END || ' (' || replace(COALESCE(m.kind, 'message'), '_', ' ') || ') was not delivered.',
         '/personnel/' || p.id, p.id, true
    FROM public.worker_messages m JOIN public.personnel p ON p.id = m.personnel_id
   WHERE m.created_at > now() - interval '24 hours' AND m.status IN ('failed', 'undelivered', 'bounced') AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  SELECT 'msg_fail:' || m.id, 'message_failed',
         'A text to ' || COALESCE(NULLIF(btrim(m.recipient_name), ''), 'someone') || ' failed to send.',
         CASE WHEN m.recipient_type = 'personnel' AND m.recipient_id IS NOT NULL THEN '/personnel/' || m.recipient_id ELSE '/messages' END,
         NULL::uuid, true
    FROM public.messages m
   WHERE m.created_at > now() - interval '24 hours' AND m.status = 'failed' AND COALESCE(m.direction, 'outbound') <> 'inbound'
     AND (COALESCE(m.recipient_name, '') LIKE 'ZZ TEST%') = p_test
  UNION ALL
  SELECT 'email_bounce:' || d.id, 'message_failed',
         'The onboarding email to ' || btrim(p.first_name || ' ' || p.last_name) || ' bounced.',
         '/personnel/' || p.id, p.id, true
    FROM public.onboarding_email_deliveries d JOIN public.personnel p ON p.id = d.personnel_id
   WHERE d.final_status = 'bounced' AND COALESCE(d.checked_at, d.sent_at) > now() - interval '24 hours' AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Shifts longer than 16 hours.
  SELECT 'long_shift:' || vp.id, 'clock',
         btrim(p.first_name || ' ' || p.last_name) || ' has a shift of ' || round((extract(epoch FROM COALESCE(vp.checked_out_at, now()) - vp.checked_in_at) / 3600)::numeric, 1)
           || ' hours starting ' || to_char(vp.checked_in_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'FMMM/FMDD') || ' at ' || l.name || CASE WHEN vp.checked_out_at IS NULL THEN ' (still open).' ELSE '.' END,
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.visit_personnel vp JOIN public.location_visits v ON v.id = vp.visit_id JOIN public.project_locations l ON l.id = v.location_id JOIN public.personnel p ON p.id = vp.personnel_id
   WHERE vp.checked_in_at > now() - interval '35 days' AND COALESCE(vp.checked_out_at, now()) - vp.checked_in_at > interval '16 hours'
     AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Two visits for the same person that overlap.
  SELECT 'overlap:' || a.id || ':' || b.id, 'clock',
         btrim(p.first_name || ' ' || p.last_name) || ' has two overlapping visits on ' || to_char(b.checked_in_at AT TIME ZONE 'America/Chicago', 'FMMM/FMDD') || '.',
         '/personnel/' || p.id, p.id, true
    FROM public.visit_personnel a JOIN public.visit_personnel b ON b.personnel_id = a.personnel_id AND b.id > a.id
         AND a.checked_in_at < COALESCE(b.checked_out_at, now()) AND b.checked_in_at < COALESCE(a.checked_out_at, now())
    JOIN public.personnel p ON p.id = a.personnel_id
   WHERE a.checked_in_at > now() - interval '35 days' AND b.checked_in_at > now() - interval '35 days' AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- More than 84 hours in one week.
  SELECT 'week84:' || p.id || ':' || w.wk, 'clock',
         btrim(p.first_name || ' ' || p.last_name) || ' has ' || round(w.h, 1) || ' hours in the week of ' || to_char(w.wk, 'FMMM/FMDD') || ' (over 84).',
         '/personnel/' || p.id, p.id, true
    FROM (SELECT te.personnel_id, date_trunc('week', te.entry_date)::date wk, sum(te.hours) h FROM public.time_entries te
           WHERE te.voided_at IS NULL AND te.personnel_id IS NOT NULL AND te.entry_date >= current_date - 35 GROUP BY 1, 2 HAVING sum(te.hours) > 84) w
    JOIN public.personnel p ON p.id = w.personnel_id
   WHERE (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- People still on the roster of a closed site.
  SELECT 'closed_roster:' || l.id, 'closed_site',
         count(*) || CASE WHEN count(*) = 1 THEN ' person is' ELSE ' people are' END || ' still on the roster of closed site ' || l.name || '.',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', NULL::uuid, false
    FROM public.location_assignments la JOIN public.project_locations l ON l.id = la.location_id
   WHERE l.status = 'closed' AND la.status IN ('active', 'pending') AND (l.name LIKE 'ZZ TEST%') = p_test
   GROUP BY l.id, l.name, l.project_id
$function$;
