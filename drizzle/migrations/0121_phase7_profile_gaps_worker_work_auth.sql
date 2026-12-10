DO $$
DECLARE d text; old text := $q$(p.work_authorization_type IS NOT NULL OR NULLIF(btrim(p.citizenship_status), '') IS NOT NULL$q$;
  new text := $q$(p.applicant_id IS NULL OR p.work_authorization_type IS NOT NULL OR NULLIF(btrim(p.citizenship_status), '') IS NOT NULL$q$;
BEGIN
  SELECT pg_get_functiondef('public._profile_gaps_core(text, uuid, uuid)'::regprocedure) INTO d;
  IF position(old IN d) = 0 THEN RAISE EXCEPTION 'profile gaps patch: expected text not found'; END IF;
  EXECUTE replace(d, old, new);
END $$;
REVOKE ALL ON FUNCTION public._profile_gaps_core(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._profile_gaps_core(text, uuid, uuid) TO service_role;