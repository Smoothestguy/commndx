CREATE OR REPLACE FUNCTION public.set_assignment_shift(p_location uuid, p_assignments uuid[], p_shift text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_loc record;
  v_zone text;
  v_old time;
  v_new time;
  v_name text;
  a record;
  n integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::app_role) OR has_role(v_uid, 'manager'::app_role)) THEN
    RAISE EXCEPTION 'Only an admin or manager can set shifts' USING ERRCODE = '42501';
  END IF;
  IF p_shift IS NULL OR p_shift NOT IN ('day', 'night') THEN
    RAISE EXCEPTION 'Shift must be day or night' USING ERRCODE = '22023';
  END IF;
  IF p_assignments IS NULL OR cardinality(p_assignments) = 0 OR cardinality(p_assignments) > 500 THEN
    RAISE EXCEPTION 'Choose between 1 and 500 people' USING ERRCODE = '22023';
  END IF;
  SELECT l.id, l.name, l.status, l.timezone,
         coalesce(l.day_shift_start, p.day_shift_start, '06:00'::time) AS day_start,
         coalesce(l.night_shift_start, p.night_shift_start) AS night_start
    INTO v_loc
    FROM project_locations l JOIN projects p ON p.id = l.project_id
   WHERE l.id = p_location;
  IF NOT FOUND THEN RAISE EXCEPTION 'Site not found' USING ERRCODE = 'P0002'; END IF;
  IF v_loc.status IN ('closed', 'complete') THEN RAISE EXCEPTION 'That site is closed' USING ERRCODE = '22023'; END IF;
  IF p_shift = 'night' AND v_loc.night_start IS NULL THEN
    RAISE EXCEPTION 'Add night shift times in site settings first' USING ERRCODE = '22023';
  END IF;
  v_zone := coalesce(nullif(v_loc.timezone, ''), 'America/Chicago');
  v_new := CASE WHEN p_shift = 'night' THEN v_loc.night_start ELSE v_loc.day_start END;

  FOR a IN
    SELECT id, personnel_id, shift_choice FROM location_assignments
     WHERE location_id = p_location AND id = ANY (p_assignments) AND status IN ('active', 'pending')
       AND shift_choice IS DISTINCT FROM p_shift
     ORDER BY id FOR UPDATE
  LOOP
    UPDATE location_assignments SET shift_choice = p_shift WHERE id = a.id;
    v_old := CASE WHEN a.shift_choice = 'night' THEN coalesce(v_loc.night_start, '18:00'::time) ELSE v_loc.day_start END;
    -- An upcoming report time that was the old shift's start moves to the new shift's start on the same site-local day.
    -- A time staff typed by hand does not match the old start and is left alone.
    UPDATE assignment_confirmations c
       SET report_at = (((c.report_at AT TIME ZONE v_zone)::date + v_new) AT TIME ZONE v_zone), updated_at = now()
     WHERE c.location_assignment_id = a.id AND c.report_at > now()
       AND (c.report_at AT TIME ZONE v_zone)::time = v_old
       AND (((c.report_at AT TIME ZONE v_zone)::date + v_new) AT TIME ZONE v_zone) > now();
    UPDATE assignment_arrivals r
       SET report_at = (((r.report_at AT TIME ZONE v_zone)::date + v_new) AT TIME ZONE v_zone), updated_at = now()
     WHERE r.location_assignment_id = a.id AND r.report_at > now() AND r.arrived_at IS NULL AND r.departed_at IS NULL
       AND (r.report_at AT TIME ZONE v_zone)::time = v_old
       AND (((r.report_at AT TIME ZONE v_zone)::date + v_new) AT TIME ZONE v_zone) > now();
    SELECT trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) INTO v_name FROM personnel WHERE id = a.personnel_id;
    INSERT INTO audit_logs (user_id, user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
    VALUES (v_uid, coalesce(auth.jwt() ->> 'email', 'unknown'), 'shift_set', 'personnel', a.personnel_id,
      jsonb_build_object('shift', a.shift_choice), jsonb_build_object('shift', p_shift),
      jsonb_build_object('personnel_name', v_name, 'location_id', v_loc.id, 'location_name', v_loc.name, 'location_assignment_id', a.id, 'source', 'staff'), true);
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.set_assignment_shift(uuid, uuid[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_assignment_shift(uuid, uuid[], text) TO authenticated;