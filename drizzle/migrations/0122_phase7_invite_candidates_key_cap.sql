DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.invite_candidates(uuid, uuid, jsonb, text, integer, integer, uuid[])'::regprocedure) INTO d;
  IF position('WHERE r.has_consent AND r.rn <= 1000' IN d) = 0 OR position('WHERE NOT r.has_consent AND r.rn <= 1000' IN d) = 0 THEN
    RAISE EXCEPTION 'invite_candidates patch: expected text not found';
  END IF;
  d := replace(d, 'WHERE r.has_consent AND r.rn <= 1000', 'WHERE r.has_consent AND r.rn <= 10000');
  d := replace(d, 'WHERE NOT r.has_consent AND r.rn <= 1000', 'WHERE NOT r.has_consent AND r.rn <= 10000');
  EXECUTE d;
END $$;
REVOKE ALL ON FUNCTION public.invite_candidates(uuid, uuid, jsonb, text, integer, integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_candidates(uuid, uuid, jsonb, text, integer, integer, uuid[]) TO authenticated, service_role;