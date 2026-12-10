-- Phase 8: "Best match" puts people who can be texted (has consent) first, then bench → rating → distance → availability → recency.
DO $do$
DECLARE
  d text;
  d2 text;
  old_frag constant text := 'CASE WHEN p_sort = ''best'' THEN (NOT m.on_bench)::int END,';
  new_frag constant text := 'CASE WHEN p_sort = ''best'' THEN (NOT m.has_consent)::int END,
             CASE WHEN p_sort = ''best'' THEN (NOT m.on_bench)::int END,';
BEGIN
  SELECT pg_get_functiondef('public.invite_candidates(uuid,uuid,jsonb,text,integer,integer,uuid[])'::regprocedure) INTO d;
  IF position('(NOT m.has_consent)::int END' IN d) > 0 THEN RETURN; END IF;
  d2 := replace(d, old_frag, new_frag);
  IF d2 = d THEN RAISE EXCEPTION 'invite_candidates: best-match ordering fragment not found'; END IF;
  EXECUTE d2;
END $do$;