CREATE OR REPLACE FUNCTION public.agency_request_gate() RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_path text; v_fn text; v_uid uuid; v_role text; v_min text; v_refuse boolean := false;
BEGIN
  BEGIN
    v_path := current_setting('request.path', true);
    IF v_path IS NULL OR v_path NOT LIKE '/rpc/%' THEN RETURN; END IF;
    IF v_path = '/rpc/agency_gate_probe' THEN PERFORM set_config('agency.gate_ran', 'on', true); RETURN; END IF;
    v_uid := auth.uid();
    IF v_uid IS NULL THEN RETURN; END IF;
    SELECT u.role INTO v_role FROM public.agency_portal_users u WHERE u.user_id = v_uid ORDER BY (u.status = 'active') DESC LIMIT 1;
    IF v_role IS NULL OR public.is_office_staff(v_uid) THEN RETURN; END IF;
    v_fn := split_part(substr(v_path, 6), '/', 1);
    SELECT c.min_role INTO v_min FROM public.agency_portal_allowed_calls c WHERE c.fn = v_fn;
    v_refuse := v_min IS NULL
      OR (v_min = 'agency_admin' AND v_role <> 'agency_admin')
      OR (v_min = 'agency_coordinator' AND v_role = 'agency_recruiter');
  EXCEPTION WHEN OTHERS THEN
    RETURN; -- never take the app down because of this check
  END;
  IF v_refuse THEN RAISE EXCEPTION 'Not available in the agency portal' USING ERRCODE = '42501'; END IF;
END $fn$;
CREATE FUNCTION public.agency_gate_probe() RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public' AS $fn$
  SELECT COALESCE(current_setting('agency.gate_ran', true), '') = 'on';
$fn$;
REVOKE ALL ON FUNCTION public.agency_gate_probe() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agency_gate_probe() TO anon, authenticated, service_role;