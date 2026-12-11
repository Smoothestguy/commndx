
-- Evidence of how a signature was made (code-verified device, or supervisor "signed on site").
ALTER TABLE public.visit_personnel ADD COLUMN IF NOT EXISTS signature_evidence jsonb;
ALTER TABLE public.timesheet_presence_signatures ADD COLUMN IF NOT EXISTS evidence jsonb;
ALTER TABLE public.document_signatures ADD COLUMN IF NOT EXISTS evidence jsonb;

-- Code-verified devices. Rows minted for signing links live 90 days and punch links 180, but for every other
-- personal link a device counts only for 14 days after its code. Silent punch bindings never count here.
CREATE OR REPLACE FUNCTION public._link_device_ok(p_contacts text[], p_devices text[])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_length(p_devices, 1), 0) BETWEEN 1 AND 8 AND EXISTS (
    SELECT 1 FROM public.link_devices d
     WHERE d.expires_at > now() AND d.contact = ANY (p_contacts)
       AND d.link_kind <> 'punch_bind' AND d.created_at > now() - interval '14 days'
       AND d.token_hash IN (SELECT encode(sha256(convert_to(x, 'UTF8')), 'hex') FROM unnest(p_devices) x WHERE length(x) BETWEEN 20 AND 100))
$function$;

CREATE OR REPLACE FUNCTION public._link_device_ok_long(p_contacts text[], p_devices text[])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_length(p_devices, 1), 0) BETWEEN 1 AND 8 AND EXISTS (
    SELECT 1 FROM public.link_devices d
     WHERE d.expires_at > now() AND d.contact = ANY (p_contacts) AND d.link_kind <> 'punch_bind'
       AND d.token_hash IN (SELECT encode(sha256(convert_to(x, 'UTF8')), 'hex') FROM unnest(p_devices) x WHERE length(x) BETWEEN 20 AND 100))
$function$;
REVOKE ALL ON FUNCTION public._link_device_ok_long(text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._link_device_ok_long(text[], text[]) TO service_role;

-- Where a code can reach a worker: mobile first, then a real email (same rule as the link gate).
CREATE OR REPLACE FUNCTION public._punch_contacts(p_personnel uuid)
 RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH p AS (
    SELECT regexp_replace(COALESCE(per.phone, ''), '\D', '', 'g') AS pd, regexp_replace(COALESCE(a.phone, ''), '\D', '', 'g') AS ad,
           lower(btrim(COALESCE(NULLIF(btrim(per.email), ''), a.email, ''))) AS em
      FROM public.personnel per LEFT JOIN public.applicants a ON a.id = per.applicant_id
     WHERE per.id = p_personnel AND per.deleted_at IS NULL
  ), n AS (
    SELECT CASE WHEN length(pd) = 10 THEN pd WHEN length(pd) = 11 AND left(pd, 1) = '1' THEN right(pd, 10)
                WHEN length(ad) = 10 THEN ad WHEN length(ad) = 11 AND left(ad, 1) = '1' THEN right(ad, 10) END AS phone,
           CASE WHEN em ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' AND em NOT LIKE '%@no-email.%' THEN em END AS email
      FROM p
  )
  SELECT COALESCE((SELECT array_remove(ARRAY[phone, email], NULL) FROM n), ARRAY[]::text[])
$function$;
REVOKE ALL ON FUNCTION public._punch_contacts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._punch_contacts(uuid) TO service_role;

-- ok: this device is the worker's remembered punch device or a code-verified one.
-- locked: the worker has a remembered device and this is not it -> texted code first.
-- unbound: nothing remembered yet (or nowhere to send a code) -> allowed; the first successful punch binds.
CREATE OR REPLACE FUNCTION public._punch_device_state(p_personnel uuid, p_devices text[])
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c text[] := public._punch_contacts(p_personnel); devs text[];
BEGIN
  IF COALESCE(array_length(c, 1), 0) = 0 THEN RETURN jsonb_build_object('state', 'unbound', 'bindable', false); END IF;
  devs := ARRAY(SELECT x FROM unnest(COALESCE(p_devices, ARRAY[]::text[])) x WHERE length(x) BETWEEN 20 AND 100 LIMIT 8);
  IF COALESCE(array_length(devs, 1), 0) > 0 AND (
       public._link_device_ok_long(c, devs)
       OR EXISTS (SELECT 1 FROM public.link_devices d, unnest(devs) x
                   WHERE d.link_kind = 'punch_bind' AND d.expires_at > now() AND d.contact = ANY (c)
                     AND d.token_hash = encode(sha256(convert_to(x || ':' || d.contact, 'UTF8')), 'hex'))) THEN
    RETURN jsonb_build_object('state', 'ok');
  END IF;
  IF EXISTS (SELECT 1 FROM public.link_devices d WHERE d.contact = ANY (c) AND d.expires_at > now() AND d.link_kind IN ('punch_bind', 'punch')) THEN
    RETURN jsonb_build_object('state', 'locked', 'locked', true,
      'channel', CASE WHEN c[1] ~ '^\d{10}$' THEN 'sms' ELSE 'email' END,
      'hint', CASE WHEN c[1] ~ '^\d{10}$' THEN right(c[1], 4) ELSE left(c[1], 1) || '•••@' || split_part(c[1], '@', 2) END);
  END IF;
  RETURN jsonb_build_object('state', 'unbound', 'bindable', true);
END $function$;
REVOKE ALL ON FUNCTION public._punch_device_state(uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._punch_device_state(uuid, text[]) TO service_role;

-- Remember (or refresh) this device for the worker after a successful punch. Hash only; 180 rolling days.
CREATE OR REPLACE FUNCTION public._punch_bind_device(p_personnel uuid, p_device text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c text[] := public._punch_contacts(p_personnel);
BEGIN
  IF COALESCE(array_length(c, 1), 0) = 0 OR p_device IS NULL OR length(p_device) NOT BETWEEN 20 AND 100 THEN RETURN; END IF;
  INSERT INTO public.link_devices (contact_type, contact, token_hash, link_kind, expires_at, last_used_at)
  VALUES (CASE WHEN c[1] ~ '^\d{10}$' THEN 'phone' ELSE 'email' END, c[1],
          encode(sha256(convert_to(p_device || ':' || c[1], 'UTF8')), 'hex'), 'punch_bind', now() + interval '180 days', now())
  ON CONFLICT (token_hash) DO UPDATE SET expires_at = now() + interval '180 days', last_used_at = now();
END $function$;
REVOKE ALL ON FUNCTION public._punch_bind_device(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._punch_bind_device(uuid, text) TO service_role;

-- For the punch edge functions (signature, history): state of a live punch link for this device.
CREATE OR REPLACE FUNCTION public.punch_link_gate(p_token uuid, p_devices text[])
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t record;
BEGIN
  SELECT personnel_id INTO t FROM public.site_checkin_tokens WHERE id = p_token AND now() <= expires_at;
  IF NOT FOUND THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  RETURN public._punch_device_state(t.personnel_id, p_devices);
END $function$;
REVOKE ALL ON FUNCTION public.punch_link_gate(uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.punch_link_gate(uuid, text[]) TO service_role;

DROP FUNCTION IF EXISTS public.get_site_checkin_info(uuid);
CREATE FUNCTION public.get_site_checkin_info(p_token uuid, p_devices text[] DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t record; open_in timestamptz; ag record; st jsonb; shown text;
BEGIN
  SELECT sct.*, pl.name AS loc_name, pl.address AS loc_address, per.first_name, per.last_name
  INTO t
  FROM site_checkin_tokens sct
  JOIN project_locations pl ON pl.id = sct.location_id
  LEFT JOIN personnel per ON per.id = sct.personnel_id
  WHERE sct.id = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('valid', false, 'reason', 'not_found'); END IF;
  IF now() > t.expires_at THEN RETURN jsonb_build_object('valid', false, 'reason', 'expired'); END IF;
  SELECT v.name, v.logo_url INTO ag FROM personnel per JOIN vendors v ON v.id = per.vendor_id
  WHERE per.id = t.personnel_id;
  -- A different phone than the worker's remembered one: site only, plus the masked contact for the code.
  st := public._punch_device_state(t.personnel_id, p_devices);
  IF st->>'state' = 'locked' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'device', 'locked', true, 'channel', st->'channel', 'hint', st->'hint',
      'location_name', t.loc_name, 'agency_name', ag.name, 'agency_logo_url', ag.logo_url);
  END IF;
  SELECT COALESCE(vp.checked_in_at, lv.check_in_at) INTO open_in
  FROM visit_personnel vp JOIN location_visits lv ON lv.id = vp.visit_id
  WHERE lv.location_id = t.location_id AND vp.personnel_id = t.personnel_id
    AND COALESCE(vp.checked_out_at, lv.check_out_at) IS NULL
  ORDER BY COALESCE(vp.checked_in_at, lv.check_in_at) DESC LIMIT 1;
  -- First name + last initial only ("Victor R."), never the full name.
  shown := btrim(COALESCE(t.first_name, '') || COALESCE(' ' || upper(left(NULLIF(btrim(t.last_name), ''), 1)) || '.', ''));
  RETURN jsonb_build_object('valid', true, 'first_name', shown,
    'location_name', t.loc_name, 'address', t.loc_address,
    'report_at', t.report_at, 'on_site_since', open_in,
    'agency_name', ag.name, 'agency_logo_url', ag.logo_url);
END $function$;
REVOKE ALL ON FUNCTION public.get_site_checkin_info(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_site_checkin_info(uuid, text[]) TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.site_punch(uuid, double precision, double precision, timestamptz, double precision, text, text, text);
CREATE FUNCTION public.site_punch(p_token uuid, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL,
  p_at timestamptz DEFAULT NULL, p_accuracy double precision DEFAULT NULL, p_override_reason text DEFAULT NULL,
  p_early_reason text DEFAULT NULL, p_late_reason text DEFAULT NULL, p_devices text[] DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t record; st jsonb; res jsonb;
  -- Supervisor Field Mode punches through the server with the service key; it has no worker device.
  is_service boolean := COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') = 'service_role';
BEGIN
  SELECT * INTO t FROM site_checkin_tokens WHERE id = p_token AND now() <= expires_at;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'invalid'); END IF;
  IF NOT is_service THEN
    st := public._punch_device_state(t.personnel_id, p_devices);
    IF st->>'state' = 'locked' THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'device', 'locked', true, 'channel', st->'channel', 'hint', st->'hint');
    END IF;
  END IF;
  UPDATE site_checkin_tokens SET last_used_at = clock_timestamp() WHERE id = p_token;
  res := public._punch_core(t.location_id, t.personnel_id, p_lat, p_lng, p_accuracy,
    NULLIF(TRIM(COALESCE(p_override_reason,'')),''), p_at,
    NULLIF(TRIM(COALESCE(p_early_reason,'')),''), NULLIF(TRIM(COALESCE(p_late_reason,'')),''));
  -- The first phone that punches successfully is remembered for this worker (first key = this phone's own).
  IF NOT is_service AND COALESCE((res->>'ok')::boolean, false) AND COALESCE(array_length(p_devices, 1), 0) > 0 THEN
    PERFORM public._punch_bind_device(t.personnel_id, p_devices[1]);
  END IF;
  RETURN res;
END $function$;
REVOKE ALL ON FUNCTION public.site_punch(uuid, double precision, double precision, timestamptz, double precision, text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.site_punch(uuid, double precision, double precision, timestamptz, double precision, text, text, text, text[]) TO anon, authenticated, service_role;
