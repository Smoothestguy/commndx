DO $$
DECLARE def text; needle text := '''Content-Type'', ''application/json'',';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO def FROM pg_proc p WHERE p.proname = 'notify_application_watchdog' AND p.pronamespace = 'public'::regnamespace;
  IF def IS NULL THEN RAISE EXCEPTION 'notify_application_watchdog not found'; END IF;
  IF position('job_secrets' IN def) > 0 THEN RETURN; END IF;
  IF position(needle IN def) = 0 THEN RAISE EXCEPTION 'unexpected trigger body'; END IF;
  EXECUTE replace(def, needle, needle || ' ''Authorization'', ''Bearer '' || (SELECT value FROM private.job_secrets WHERE name = ''cron_job_secret''),');
END $$;