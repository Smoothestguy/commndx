DROP FUNCTION public.check_returning_contact(text);
-- Gives everyone the same answer (it cannot reveal whether a contact is on file). Limited per network address and per
-- device per hour; over the limit it raises 'too_many_checks' with the minutes to wait as the hint.
CREATE FUNCTION public.check_returning_contact(_contact text, _device text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_ip text := btrim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', ''), ',', 1));
  v_subjects text[] := '{}'; v_wait int;
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' OR (auth.uid() IS NOT NULL AND public.is_office_staff(auth.uid())) THEN RETURN true; END IF;
  IF v_ip <> '' THEN v_subjects := v_subjects || ('ip:' || left(v_ip, 64)); END IF;
  IF _device ~ '^[A-Za-z0-9_-]{16,100}$' THEN v_subjects := v_subjects || ('dev:' || _device); END IF;
  IF cardinality(v_subjects) > 0 THEN
    v_wait := public.attempt_lookup(v_subjects, v_ip);
    IF v_wait > 0 THEN RAISE EXCEPTION 'too_many_checks' USING ERRCODE = 'P0001', HINT = ceil(v_wait / 60.0)::int::text; END IF;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.check_returning_contact(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_returning_contact(text, text) TO anon, authenticated, service_role;