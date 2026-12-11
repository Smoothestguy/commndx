-- Agency hours: the agency-scoped twin of the customer_ops_* read functions (hours only, the agency's own people).
CREATE FUNCTION public.agency_ops_location_ok(_location uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.location_assignments a
      JOIN public.personnel p ON p.id = a.personnel_id
      JOIN public.project_locations pl ON pl.id = a.location_id
      JOIN public.projects pr ON pr.id = pl.project_id
     WHERE a.location_id = _location AND p.vendor_id = public.agency_vendor_for(auth.uid())
       AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND pr.deleted_at IS NULL);
$fn$;

CREATE FUNCTION public.agency_ops_people_ok(_location uuid, _personnel uuid[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT public.agency_ops_location_ok(_location) AND COALESCE(array_length(_personnel, 1), 0) BETWEEN 1 AND 200
     AND NOT EXISTS (
       SELECT 1 FROM unnest(_personnel) x(id)
        WHERE NOT EXISTS (
          SELECT 1 FROM public.personnel p JOIN public.location_assignments a ON a.personnel_id = p.id AND a.location_id = _location
           WHERE p.id = x.id AND p.vendor_id = public.agency_vendor_for(auth.uid()) AND p.deleted_at IS NULL AND p.merged_into_id IS NULL));
$fn$;

CREATE FUNCTION public.agency_ops_locations()
RETURNS TABLE(location_id uuid, location_name text, project_id uuid, project_name text, city text, state text, status text, timezone text, active_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT pl.id, pl.name, pr.id, pr.name, pl.city, pl.state, pl.status::text, pl.timezone,
    (SELECT count(*) FROM public.location_assignments a JOIN public.personnel p ON p.id = a.personnel_id
      WHERE a.location_id = pl.id AND a.status = 'active' AND p.vendor_id = public.agency_vendor_for(auth.uid()) AND p.deleted_at IS NULL AND p.merged_into_id IS NULL)
  FROM public.project_locations pl JOIN public.projects pr ON pr.id = pl.project_id
  WHERE public.agency_vendor_for(auth.uid()) IS NOT NULL AND pr.deleted_at IS NULL
    AND EXISTS (SELECT 1 FROM public.location_assignments a JOIN public.personnel p ON p.id = a.personnel_id
                 WHERE a.location_id = pl.id AND p.vendor_id = public.agency_vendor_for(auth.uid()) AND p.deleted_at IS NULL AND p.merged_into_id IS NULL)
  ORDER BY (pl.status::text = 'closed'), pr.name, pl.name
$fn$;

-- Same row shape as customer_ops_attendance so the same screens and export work, but clock times are never returned.
CREATE FUNCTION public.agency_ops_attendance(_location uuid, _from date, _to date)
RETURNS TABLE(visit_personnel_id uuid, personnel_id uuid, first_name text, last_name text, local_day date, in_at timestamptz, out_at timestamptz, hours numeric, signed boolean, on_site boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE z text; vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL OR NOT public.agency_ops_location_ok(_location) THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  IF _to < _from OR _to - _from > 62 THEN RAISE EXCEPTION 'Choose a range of 62 days or less'; END IF;
  SELECT coalesce(pl.timezone, 'America/Chicago') INTO z FROM public.project_locations pl WHERE pl.id = _location;
  RETURN QUERY
  SELECT t.visit_personnel_id, t.personnel_id, pe.first_name::text, pe.last_name::text, (t.in_at AT TIME ZONE z)::date,
         NULL::timestamptz, NULL::timestamptz, t.hours::numeric, t.signature_url IS NOT NULL, t.out_at IS NULL
  FROM public.personnel_location_trail t JOIN public.personnel pe ON pe.id = t.personnel_id
  WHERE t.location_id = _location AND pe.vendor_id = vid AND pe.deleted_at IS NULL AND pe.merged_into_id IS NULL
    AND t.in_at >= (_from::timestamp AT TIME ZONE z) - interval '1 day'
    AND t.in_at < ((_to + 1)::timestamp AT TIME ZONE z) + interval '1 day'
    AND (t.in_at AT TIME ZONE z)::date BETWEEN _from AND _to
  ORDER BY (t.in_at AT TIME ZONE z)::date DESC, pe.last_name, pe.first_name;
END $fn$;

CREATE FUNCTION public.agency_ops_roster(_location uuid)
RETURNS TABLE(personnel_id uuid, first_name text, last_name text, role_label text, roster text, checkin text, arrived_today boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); today date;
BEGIN
  IF vid IS NULL OR NOT public.agency_ops_location_ok(_location) THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(l.timezone, ''), 'America/Chicago'))::date INTO today FROM public.project_locations l WHERE l.id = _location;
  RETURN QUERY
  SELECT pe.id, pe.first_name::text, pe.last_name::text, a.role_label::text, public._agency_roster_state(_location, pe.id),
         (SELECT c.status::text FROM public.assignment_checkins c WHERE c.location_id = _location AND c.personnel_id = pe.id ORDER BY c.created_at DESC LIMIT 1),
         EXISTS (SELECT 1 FROM public.assignment_arrivals r WHERE r.location_id = _location AND r.personnel_id = pe.id AND r.work_date = today AND r.arrived_at IS NOT NULL)
  FROM public.location_assignments a JOIN public.personnel pe ON pe.id = a.personnel_id
  WHERE a.location_id = _location AND pe.vendor_id = vid AND pe.deleted_at IS NULL AND pe.merged_into_id IS NULL
  ORDER BY (a.status = 'active') DESC, pe.last_name, pe.first_name;
END $fn$;

REVOKE ALL ON FUNCTION public.agency_ops_location_ok(uuid), public.agency_ops_people_ok(uuid, uuid[]), public.agency_ops_locations(), public.agency_ops_attendance(uuid, date, date), public.agency_ops_roster(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_ops_location_ok(uuid), public.agency_ops_people_ok(uuid, uuid[]), public.agency_ops_locations(), public.agency_ops_attendance(uuid, date, date), public.agency_ops_roster(uuid) TO authenticated, service_role;