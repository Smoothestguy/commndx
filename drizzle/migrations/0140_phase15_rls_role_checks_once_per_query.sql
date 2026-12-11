-- Phase 15 item 11: wrap auth.uid() and constant-argument role helpers in (SELECT ...) so they are evaluated
-- once per query. Same rewrite as scripts/rls/initplan.py; every policy is compared before and after with the
-- wrappers stripped, and any difference aborts the whole migration.
CREATE FUNCTION public._p15_rewrite(expr text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE
  s text := expr;
  carg constant text := $re$(?:~~UID~~|'[^']*'(?:::[a-z_][a-z0-9_ .]*)?|\d+)$re$;
  skip constant text := $re$(?!(?:coalesce|nullif|lower|upper|btrim|trim|length|any|all|array|exists|now)\()$re$;
  cargs text;
BEGIN
  IF s IS NULL THEN RETURN NULL; END IF;
  cargs := '(?:' || carg || ', )*~~UID~~(?:, ' || carg || ')*';
  s := replace(s, '( SELECT auth.uid() AS uid)', '~~UID~~');
  s := regexp_replace(s, $re$\(\s*SELECT\s+auth\.uid\(\)\s*\)$re$, '~~UID~~', 'gi');
  s := replace(s, 'auth.uid()', '~~UID~~');
  -- Already-wrapped helper calls are unwrapped, then every helper call is wrapped the same way.
  s := regexp_replace(s, $re$\( SELECT ((?:public\.)?$re$ || skip || $re$([a-z_][a-z0-9_]*)\(($re$ || cargs || $re$)\)) AS \2\)$re$, '\1', 'g');
  s := regexp_replace(s, $re$(?<![A-Za-z0-9_.])((?:public\.)?)$re$ || skip || $re$([a-z_][a-z0-9_]*)\(($re$ || cargs || $re$)\)$re$, '( SELECT \1\2(\3) AS \2)', 'g');
  RETURN replace(s, '~~UID~~', '( SELECT auth.uid() AS uid)');
END $f$;

CREATE FUNCTION public._p15_norm(expr text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE s text := expr; i int;
BEGIN
  IF s IS NULL THEN RETURN NULL; END IF;
  FOR i IN 1..4 LOOP
    s := regexp_replace(s, $re$\(\s*SELECT\s+auth\.uid\(\)(?:\s+AS\s+uid)?\s*\)$re$, 'auth.uid()', 'gi');
    s := regexp_replace(s, $re$\(\s*SELECT\s+((?:public\.)?[a-z_][a-z0-9_]*\((?:[^()]|\([^()]*\))*\))\s+AS\s+[a-z_][a-z0-9_]*\s*\)$re$, '\1', 'gi');
  END LOOP;
  RETURN btrim(regexp_replace(s, '\s+', ' ', 'g'));
END $f$;

CREATE TEMP TABLE _p15_policies ON COMMIT DROP AS
  SELECT tablename::text AS tablename, policyname::text AS policyname, qual, with_check
  FROM pg_policies WHERE schemaname = 'public';

DO $do$
DECLARE r record; q text; w text; nq text; nw text; stmt text; n int := 0;
BEGIN
  FOR r IN SELECT * FROM _p15_policies ORDER BY tablename, policyname LOOP
    q := public._p15_rewrite(r.qual); w := public._p15_rewrite(r.with_check);
    IF q IS NOT DISTINCT FROM r.qual AND w IS NOT DISTINCT FROM r.with_check THEN CONTINUE; END IF;
    IF public._p15_norm(q) IS DISTINCT FROM public._p15_norm(r.qual) OR public._p15_norm(w) IS DISTINCT FROM public._p15_norm(r.with_check) THEN
      RAISE EXCEPTION 'Rewrite would change the logic of policy % on %', r.policyname, r.tablename;
    END IF;
    stmt := format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename);
    IF q IS DISTINCT FROM r.qual THEN stmt := stmt || ' USING (' || q || ')'; END IF;
    IF w IS DISTINCT FROM r.with_check THEN stmt := stmt || ' WITH CHECK (' || w || ')'; END IF;
    EXECUTE stmt;
    SELECT p.qual, p.with_check INTO nq, nw FROM pg_policies p
     WHERE p.schemaname = 'public' AND p.tablename = r.tablename AND p.policyname = r.policyname;
    IF public._p15_norm(nq) IS DISTINCT FROM public._p15_norm(r.qual) OR public._p15_norm(nw) IS DISTINCT FROM public._p15_norm(r.with_check) THEN
      RAISE EXCEPTION 'Stored policy % on % differs from the original logic', r.policyname, r.tablename;
    END IF;
    n := n + 1;
  END LOOP;
  IF n = 0 THEN RAISE EXCEPTION 'No policy was rewritten; expected several hundred'; END IF;
  RAISE NOTICE 'policies rewritten: %', n;
END $do$;

DROP FUNCTION public._p15_rewrite(text);
DROP FUNCTION public._p15_norm(text);