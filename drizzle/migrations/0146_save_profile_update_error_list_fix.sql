DO $$
DECLARE d text; n text;
BEGIN
  SELECT pg_get_functiondef('public.save_profile_update(text, uuid, jsonb, uuid)'::regprocedure) INTO d;
  n := regexp_replace(d, $q$v_err := v_err \|\| ('[a-z_]+')$q$, $q$v_err := array_append(v_err, \1::text)$q$, 'g');
  IF n = d THEN RAISE EXCEPTION 'save profile error-list patch: nothing to change'; END IF;
  IF position($q$v_err || '$q$ IN n) > 0 THEN RAISE EXCEPTION 'save profile error-list patch: leftovers'; END IF;
  EXECUTE n;
END $$;
REVOKE ALL ON FUNCTION public.save_profile_update(text, uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_profile_update(text, uuid, jsonb, uuid) TO service_role;