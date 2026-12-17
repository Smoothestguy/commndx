-- Once-only helper: true the first time an (action, subject) is seen inside the window, false afterwards.
CREATE OR REPLACE FUNCTION public.attempt_once(p_action text, p_subject text, p_minutes integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text := left(coalesce(p_action, ''), 60);
  v_subject text := left(coalesce(p_subject, ''), 200);
  v_minutes integer := least(greatest(coalesce(p_minutes, 60), 1), 2880); -- events are kept two days
BEGIN
  IF v_action = '' OR v_subject = '' THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('attempt_once:' || v_action || ':' || v_subject, 0));
  IF EXISTS (SELECT 1 FROM public.attempt_events e
              WHERE e.action = v_action AND e.subject = v_subject
                AND e.created_at > now() - make_interval(mins => v_minutes)) THEN
    RETURN false;
  END IF;
  INSERT INTO public.attempt_events (action, subject) VALUES (v_action, v_subject);
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.attempt_once(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attempt_once(text, text, integer) TO service_role;

-- Document photo check: counted per network address per hour and overall per day.
-- Numbers live in integration_settings.document_check_limits; missing or wrong values fall back to 100 / 1000.
CREATE OR REPLACE FUNCTION public.document_check_allowed(p_ip text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s jsonb;
  v_hour integer;
  v_day integer;
  v_ip text := nullif(left(trim(coalesce(p_ip, '')), 64), '');
BEGIN
  SELECT setting_value INTO s FROM public.integration_settings WHERE setting_key = 'document_check_limits';
  v_hour := least(100000, greatest(1, coalesce(
    CASE WHEN jsonb_typeof(s -> 'per_network_per_hour') = 'number' THEN floor(least((s ->> 'per_network_per_hour')::numeric, 100000)) END, 100)))::integer;
  v_day := least(1000000, greatest(1, coalesce(
    CASE WHEN jsonb_typeof(s -> 'per_day') = 'number' THEN floor(least((s ->> 'per_day')::numeric, 1000000)) END, 1000)))::integer;

  PERFORM pg_advisory_xact_lock(hashtextextended('document_check', 0));
  DELETE FROM public.attempt_events WHERE created_at < now() - interval '2 days';

  IF (SELECT count(*) FROM public.attempt_events e
       WHERE e.action = 'doc_check' AND e.created_at > now() - interval '24 hours') >= v_day THEN
    RETURN false;
  END IF;
  -- An unknown address is counted for the day only, so one shared bucket never stops everyone.
  IF v_ip IS NOT NULL AND (SELECT count(*) FROM public.attempt_events e
       WHERE e.action = 'doc_check' AND e.subject = 'ip:' || v_ip AND e.created_at > now() - interval '1 hour') >= v_hour THEN
    RETURN false;
  END IF;
  INSERT INTO public.attempt_events (action, subject, ip) VALUES ('doc_check', 'ip:' || coalesce(v_ip, 'unknown'), v_ip);
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.document_check_allowed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.document_check_allowed(text) TO service_role;

-- Self-check on throwaway entries (removed again), then save the starting numbers.
DO $$
DECLARE had_setting boolean; had_events boolean;
BEGIN
  IF NOT public.attempt_once('zz_selftest', 'a', 60) THEN RAISE EXCEPTION 'attempt_once: first call must pass'; END IF;
  IF public.attempt_once('zz_selftest', 'a', 60) THEN RAISE EXCEPTION 'attempt_once: second call must be refused'; END IF;
  IF NOT public.attempt_once('zz_selftest', 'b', 60) THEN RAISE EXCEPTION 'attempt_once: another subject must pass'; END IF;
  IF public.attempt_once('zz_selftest', '', 60) OR public.attempt_once(NULL, 'a', 60) THEN RAISE EXCEPTION 'attempt_once: empty must be refused'; END IF;
  DELETE FROM public.attempt_events WHERE action = 'zz_selftest';

  SELECT EXISTS (SELECT 1 FROM public.integration_settings WHERE setting_key = 'document_check_limits') INTO had_setting;
  SELECT EXISTS (SELECT 1 FROM public.attempt_events WHERE action = 'doc_check') INTO had_events;
  IF NOT had_setting AND NOT had_events THEN
    INSERT INTO public.integration_settings (setting_key, setting_value)
    VALUES ('document_check_limits', '{"per_network_per_hour": 2, "per_day": 5}'::jsonb);
    IF NOT (public.document_check_allowed('zz-test-a') AND public.document_check_allowed('zz-test-a')) THEN RAISE EXCEPTION 'doc check: first two must pass'; END IF;
    IF public.document_check_allowed('zz-test-a') THEN RAISE EXCEPTION 'doc check: third from one address must be refused'; END IF;
    IF NOT public.document_check_allowed('zz-test-b') THEN RAISE EXCEPTION 'doc check: another address must pass'; END IF;
    IF NOT (public.document_check_allowed('') AND public.document_check_allowed(NULL)) THEN RAISE EXCEPTION 'doc check: unknown address counts for the day only'; END IF;
    IF public.document_check_allowed('zz-test-c') THEN RAISE EXCEPTION 'doc check: daily cap must refuse'; END IF;
    UPDATE public.integration_settings SET setting_value = '{"per_network_per_hour": "x"}'::jsonb WHERE setting_key = 'document_check_limits';
    DELETE FROM public.attempt_events WHERE action = 'doc_check';
    IF NOT public.document_check_allowed('zz-test-d') THEN RAISE EXCEPTION 'doc check: a wrong setting falls back to the defaults'; END IF;
    DELETE FROM public.attempt_events WHERE action = 'doc_check';
    UPDATE public.integration_settings SET setting_value = '{"per_network_per_hour": 100, "per_day": 1000}'::jsonb, updated_at = now()
     WHERE setting_key = 'document_check_limits';
  ELSIF NOT had_setting THEN
    INSERT INTO public.integration_settings (setting_key, setting_value)
    VALUES ('document_check_limits', '{"per_network_per_hour": 100, "per_day": 1000}'::jsonb);
  END IF;
END $$;