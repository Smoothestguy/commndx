DO $$
DECLARE d text; old text := $q$(COALESCE(NULLIF(p.photo_url, ''), NULLIF(a.photo_url, '')) IS NOT NULL),$q$;
  new text := $q$(COALESCE(NULLIF(CASE WHEN p.photo_url LIKE 'https://ui-avatars.com/%' THEN '' ELSE p.photo_url END, ''), NULLIF(a.photo_url, '')) IS NOT NULL),$q$;
BEGIN
  SELECT pg_get_functiondef('public._profile_gaps_core(text, uuid, uuid)'::regprocedure) INTO d;
  IF position(old IN d) = 0 THEN RAISE EXCEPTION 'profile gaps patch: expected text not found'; END IF;
  EXECUTE replace(d, old, new);
END $$;
REVOKE ALL ON FUNCTION public._profile_gaps_core(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._profile_gaps_core(text, uuid, uuid) TO service_role;