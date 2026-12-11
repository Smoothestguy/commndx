-- Shift helpers: every caller is a server function or a definer function, never a signed-in browser session.
REVOKE ALL ON FUNCTION public._shift_start_for(uuid, timestamptz), public._shift_end_for(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._shift_start_for(uuid, timestamptz), public._shift_end_for(uuid, timestamptz) TO service_role;

-- Customer-authorized headcounts per site: never for an agency portal account (another site's staffing is not theirs to see).
CREATE OR REPLACE FUNCTION public.location_authorized_asof(p_location uuid, p_date date DEFAULT CURRENT_DATE)
 RETURNS TABLE(line_kind text, label text, authorized integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT l.line_kind, l.label, SUM(l.qty_delta)::int
  FROM location_task_order_lines l
  JOIN location_task_orders t ON t.id = l.task_order_id
  WHERE t.location_id = p_location AND t.effective_date <= p_date AND t.status = 'accepted'
    AND NOT public.is_agency_portal_user(auth.uid())
  GROUP BY l.line_kind, l.label
  HAVING SUM(l.qty_delta) <> 0
$function$;

CREATE OR REPLACE FUNCTION public.location_to_at(p_location uuid, p_at timestamp with time zone)
 RETURNS TABLE(line_kind text, label text, authorized integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT l.line_kind,l.label,GREATEST(0,sum(l.qty_delta))::int FROM location_task_order_lines l JOIN location_task_orders t ON t.id=l.task_order_id JOIN project_locations pl ON pl.id=t.location_id WHERE t.location_id=p_location AND t.status='accepted' AND NOT public.is_agency_portal_user(auth.uid()) AND (t.effective_date+COALESCE(t.effective_time,'00:00'::time)) AT TIME ZONE COALESCE(pl.timezone,'America/Chicago')<=p_at GROUP BY l.line_kind,l.label $function$;