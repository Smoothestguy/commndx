CREATE TABLE public.security_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.security_settings TO authenticated;
GRANT ALL ON public.security_settings TO service_role;
ALTER TABLE public.security_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read security settings" ON public.security_settings FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins add security settings" ON public.security_settings FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins change security settings" ON public.security_settings FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
INSERT INTO public.security_settings (id) VALUES (true);

-- Short-lived counters: one row per wrong code, code send, page open or contact check.
CREATE TABLE public.attempt_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action text NOT NULL,
  subject text NOT NULL,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attempt_events_subject_idx ON public.attempt_events (subject, action, created_at DESC);
CREATE INDEX attempt_events_created_idx ON public.attempt_events (created_at);
GRANT ALL ON public.attempt_events TO service_role;
ALTER TABLE public.attempt_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages attempt events" ON public.attempt_events FOR ALL TO service_role USING (true) WITH CHECK (true);

-- The lock log: every lock with the link or phone, network address, time and reason.
CREATE TABLE public.attempt_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  subjects text[] NOT NULL,
  link_kind text,
  contact text,
  person_name text,
  person_id uuid,
  ip text,
  reason text NOT NULL,
  locked_until timestamptz NOT NULL,
  cleared_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attempt_locks_created_idx ON public.attempt_locks (created_at DESC);
CREATE INDEX attempt_locks_until_idx ON public.attempt_locks (locked_until);
GRANT SELECT ON public.attempt_locks TO authenticated;
GRANT ALL ON public.attempt_locks TO service_role;
ALTER TABLE public.attempt_locks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read the lock log" ON public.attempt_locks FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Service role manages locks" ON public.attempt_locks FOR ALL TO service_role USING (true) WITH CHECK (true);

-- The numbers in force: the built-in values unless an admin saved another, always inside a sane range.
CREATE FUNCTION public.attempt_limits() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_object_agg(d.key, least(d.max, greatest(1, coalesce(
           CASE WHEN jsonb_typeof(s.limits -> d.key) = 'number' THEN floor((s.limits ->> d.key)::numeric)::int END, d.def))))
    FROM (VALUES ('wrong_tries', 5, 50), ('lock_minutes', 15, 1440), ('sends_per_hour', 3, 50), ('sends_per_day', 10, 200),
                 ('opens_per_hour', 60, 10000), ('checks_per_hour', 10, 1000), ('alert_locks_per_day', 2, 50)) d(key, def, max)
    LEFT JOIN public.security_settings s ON s.id
$$;

-- Seconds left on a live lock for any of these subjects (0 = not locked).
CREATE FUNCTION public.attempt_check(p_scope text, p_subjects text[]) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(ceil(extract(epoch FROM max(locked_until) - now()))::int, 0)
    FROM public.attempt_locks
   WHERE scope = p_scope AND subjects && p_subjects AND cleared_at IS NULL AND locked_until > now()
$$;

-- Writes one lock to the log and, when the same link or phone is locked again within a day, one staff bell notice.
CREATE FUNCTION public._attempt_lock(p_scope text, p_subjects text[], p_reason text, p_ip text, p_link_kind text, p_contact text, p_person_type text, p_person_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  l jsonb := public.attempt_limits();
  v_name text; v_person uuid; v_id uuid; v_count int; v_who text;
BEGIN
  IF p_person_id IS NOT NULL AND p_person_type = 'personnel' THEN
    SELECT btrim(concat_ws(' ', first_name, last_name)), id INTO v_name, v_person FROM public.personnel WHERE id = p_person_id;
  ELSIF p_person_id IS NOT NULL AND p_person_type = 'applicant' THEN
    SELECT btrim(concat_ws(' ', first_name, last_name)) INTO v_name FROM public.applicants WHERE id = p_person_id;
  END IF;
  IF v_name IS NULL AND p_contact IS NOT NULL THEN
    SELECT btrim(concat_ws(' ', first_name, last_name)), id INTO v_name, v_person FROM public.personnel
     WHERE deleted_at IS NULL AND (public.normalize_phone(phone) = p_contact OR lower(email) = p_contact) ORDER BY created_at DESC LIMIT 1;
    IF v_name IS NULL THEN
      SELECT btrim(concat_ws(' ', first_name, last_name)) INTO v_name FROM public.applicants
       WHERE merged_into_id IS NULL AND (phone = p_contact OR lower(email) = p_contact) ORDER BY created_at DESC LIMIT 1;
    END IF;
  END IF;
  INSERT INTO public.attempt_locks (scope, subjects, link_kind, contact, person_name, person_id, ip, reason, locked_until)
  VALUES (p_scope, p_subjects, p_link_kind, p_contact, nullif(v_name, ''), v_person, nullif(p_ip, ''), p_reason, now() + make_interval(mins => (l ->> 'lock_minutes')::int))
  RETURNING id INTO v_id;

  SELECT count(*) INTO v_count FROM public.attempt_locks WHERE created_at > now() - interval '24 hours' AND subjects && p_subjects;
  IF v_count >= (l ->> 'alert_locks_per_day')::int AND NOT EXISTS (
       SELECT 1 FROM public.attempt_locks WHERE created_at > now() - interval '24 hours' AND subjects && p_subjects AND notified_at IS NOT NULL) THEN
    UPDATE public.attempt_locks SET notified_at = now() WHERE id = v_id;
    -- Made-up people never reach the staff bell.
    IF coalesce(v_name, '') NOT LIKE 'ZZ TEST%' THEN
      v_who := coalesce(nullif(v_name, ''), CASE WHEN p_contact ~ '^[0-9]{10}$' THEN 'the number ending in ' || right(p_contact, 4) ELSE 'an unknown person' END);
      INSERT INTO public.admin_notifications (user_id, title, message, notification_type, is_read, priority, link_url, related_id, group_key)
      SELECT u.user_id,
             CASE WHEN nullif(v_name, '') IS NOT NULL THEN 'Possible guessing on ' || v_name || '''s link' ELSE 'Possible guessing on a link for ' || v_who END,
             'The link or phone for ' || v_who || ' was locked ' || v_count || ' times in the last 24 hours ('
               || CASE p_reason WHEN 'wrong_code' THEN 'too many wrong codes' ELSE 'too many page opens' END || ')'
               || CASE WHEN nullif(p_ip, '') IS NOT NULL THEN ', last from ' || p_ip ELSE '' END
               || '. If it was not them, send them a new link.',
             'possible_guessing', false, 'high',
             CASE WHEN v_person IS NOT NULL THEN '/personnel/' || v_person ELSE '/settings' END, v_person, 'possible_guessing_' || v_id
        FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role IN ('admin'::public.app_role, 'manager'::public.app_role)) u;
    END IF;
  END IF;
  RETURN (l ->> 'lock_minutes')::int * 60;
END $$;

-- One wrong code. Returns { wait: seconds locked (0 = not locked), left: tries left }.
CREATE FUNCTION public.attempt_wrong(p_subjects text[], p_ip text, p_link_kind text, p_contact text, p_person_type text DEFAULT NULL, p_person_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  l jsonb := public.attempt_limits();
  v_max int := (l ->> 'wrong_tries')::int;
  s text; v_wait int; v_n int; v_worst int := 0;
BEGIN
  FOR s IN SELECT x FROM unnest(p_subjects) x ORDER BY x LOOP PERFORM pg_advisory_xact_lock(hashtextextended('attempt:' || s, 0)); END LOOP;
  v_wait := public.attempt_check('code', p_subjects);
  IF v_wait > 0 THEN RETURN jsonb_build_object('wait', v_wait, 'left', 0); END IF;
  INSERT INTO public.attempt_events (action, subject, ip) SELECT 'wrong', x, nullif(p_ip, '') FROM unnest(p_subjects) x;
  FOREACH s IN ARRAY p_subjects LOOP
    SELECT count(*) INTO v_n FROM public.attempt_events e
     WHERE e.action = 'wrong' AND e.subject = s
       AND e.created_at > greatest(now() - interval '24 hours',
             coalesce((SELECT max(k.created_at) FROM public.attempt_locks k WHERE k.scope = 'code' AND k.subjects @> ARRAY[s]), '-infinity'::timestamptz));
    v_worst := greatest(v_worst, v_n);
  END LOOP;
  IF v_worst >= v_max THEN
    RETURN jsonb_build_object('wait', public._attempt_lock('code', p_subjects, 'wrong_code', p_ip, p_link_kind, p_contact, p_person_type, p_person_id), 'left', 0);
  END IF;
  RETURN jsonb_build_object('wait', 0, 'left', v_max - v_worst);
END $$;

-- Seconds until one more event fits under p_max within p_window (0 = it fits now).
CREATE FUNCTION public._attempt_window_wait(p_action text, p_subject text, p_window interval, p_max int) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce((SELECT greatest(1, ceil(extract(epoch FROM e.created_at + p_window - now()))::int)
                     FROM public.attempt_events e
                    WHERE e.action = p_action AND e.subject = p_subject AND e.created_at > now() - p_window
                    ORDER BY e.created_at DESC OFFSET greatest(p_max, 1) - 1 LIMIT 1), 0)
$$;

-- One code send to a phone or email. Returns seconds to wait (0 = counted, send it).
CREATE FUNCTION public.attempt_send(p_subject text, p_ip text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l jsonb := public.attempt_limits(); v_wait int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('attempt:' || p_subject, 0));
  DELETE FROM public.attempt_events WHERE created_at < now() - interval '2 days';
  v_wait := greatest(public._attempt_window_wait('send', p_subject, interval '1 hour', (l ->> 'sends_per_hour')::int),
                     public._attempt_window_wait('send', p_subject, interval '24 hours', (l ->> 'sends_per_day')::int));
  IF v_wait > 0 THEN RETURN v_wait; END IF;
  INSERT INTO public.attempt_events (action, subject, ip) VALUES ('send', p_subject, nullif(p_ip, ''));
  RETURN 0;
END $$;

-- One page open of a personal link. Returns seconds to wait (0 = counted, show the page).
CREATE FUNCTION public.attempt_open(p_subject text, p_ip text, p_link_kind text, p_contact text DEFAULT NULL, p_person_type text DEFAULT NULL, p_person_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l jsonb := public.attempt_limits(); v_wait int; v_n int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('attempt:' || p_subject, 0));
  v_wait := public.attempt_check('open', ARRAY[p_subject]);
  IF v_wait > 0 THEN RETURN v_wait; END IF;
  SELECT count(*) INTO v_n FROM public.attempt_events e
   WHERE e.action = 'open' AND e.subject = p_subject
     AND e.created_at > greatest(now() - interval '1 hour',
           coalesce((SELECT max(k.created_at) FROM public.attempt_locks k WHERE k.scope = 'open' AND k.subjects @> ARRAY[p_subject]), '-infinity'::timestamptz));
  IF v_n >= (l ->> 'opens_per_hour')::int THEN
    RETURN public._attempt_lock('open', ARRAY[p_subject], 'too_many_opens', p_ip, p_link_kind, p_contact, p_person_type, p_person_id);
  END IF;
  INSERT INTO public.attempt_events (action, subject, ip) VALUES ('open', p_subject, nullif(p_ip, ''));
  RETURN 0;
END $$;

-- One contact check from a network address and/or device. Returns seconds to wait (0 = counted).
CREATE FUNCTION public.attempt_lookup(p_subjects text[], p_ip text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l jsonb := public.attempt_limits(); s text; v_wait int := 0;
BEGIN
  FOR s IN SELECT x FROM unnest(p_subjects) x ORDER BY x LOOP PERFORM pg_advisory_xact_lock(hashtextextended('attempt:' || s, 0)); END LOOP;
  FOREACH s IN ARRAY p_subjects LOOP
    v_wait := greatest(v_wait, public._attempt_window_wait('lookup', s, interval '1 hour', (l ->> 'checks_per_hour')::int));
  END LOOP;
  IF v_wait > 0 THEN RETURN v_wait; END IF;
  INSERT INTO public.attempt_events (action, subject, ip) SELECT 'lookup', x, nullif(p_ip, '') FROM unnest(p_subjects) x;
  RETURN 0;
END $$;

-- A correct code clears that person's counters and any live lock.
CREATE FUNCTION public.attempt_clear(p_subjects text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM public.attempt_events WHERE subject = ANY (p_subjects);
  UPDATE public.attempt_locks SET cleared_at = now() WHERE subjects && p_subjects AND cleared_at IS NULL AND locked_until > now();
END $$;

REVOKE ALL ON FUNCTION public.attempt_limits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attempt_check(text, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._attempt_lock(text, text[], text, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attempt_wrong(text[], text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._attempt_window_wait(text, text, interval, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attempt_send(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attempt_open(text, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attempt_lookup(text[], text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attempt_clear(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attempt_limits() TO service_role;
GRANT EXECUTE ON FUNCTION public.attempt_check(text, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.attempt_wrong(text[], text, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.attempt_send(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.attempt_open(text, text, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.attempt_lookup(text[], text) TO service_role;
GRANT EXECUTE ON FUNCTION public.attempt_clear(text[]) TO service_role;

-- Onboarding link: page opens are counted only when the page itself asks (not when another server step checks the link),
-- and never for a signed-in admin or manager.
CREATE OR REPLACE FUNCTION public.onboarding_link_open(p_token text, p_devices text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v jsonb := public.validate_onboarding_token(p_token);
  v_phone text; v_email text; v_wait int; v_headers jsonb;
BEGIN
  IF v->>'status' IS DISTINCT FROM 'valid' THEN RETURN v; END IF;
  IF auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) THEN RETURN v; END IF;
  v_phone := public.normalize_phone(v->'personnel'->>'phone');
  IF v_phone IS NOT NULL AND v_phone !~ '^[0-9]{10}$' THEN v_phone := NULL; END IF;
  v_email := lower(btrim(COALESCE(v->'personnel'->>'email', '')));
  IF v_email = '' OR v_email LIKE '%@no-email.%' OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN v_email := NULL; END IF;
  IF coalesce(auth.role(), '') <> 'service_role' AND coalesce(current_setting('request.path', true), '') LIKE '%/rpc/onboarding_link_open' THEN
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    v_wait := public.attempt_open('link:' || encode(sha256(convert_to('onboarding:' || p_token, 'UTF8')), 'hex'),
      btrim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), 'onboarding', coalesce(v_phone, v_email), 'personnel', (v->'token'->>'personnel_id')::uuid);
    IF v_wait > 0 THEN RETURN jsonb_build_object('status', 'wait', 'minutes', ceil(v_wait / 60.0)::int); END IF;
  END IF;
  IF public._link_device_ok(array_remove(ARRAY[v_phone, v_email], NULL), p_devices) THEN RETURN v; END IF;
  RETURN jsonb_build_object('status', 'locked', 'expires_at', v->'token'->'expires_at',
    'channel', CASE WHEN v_phone IS NOT NULL THEN 'sms' WHEN v_email IS NOT NULL THEN 'email' END,
    'hint', CASE WHEN v_phone IS NOT NULL THEN right(v_phone, 4)
                 WHEN v_email IS NOT NULL THEN left(v_email, 1) || '•••@' || split_part(v_email, '@', 2) END);
END $function$;