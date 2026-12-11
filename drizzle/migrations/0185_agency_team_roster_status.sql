CREATE OR REPLACE FUNCTION public.agency_team_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'people', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
        'can_link', public.normalize_phone(p.phone) IS NOT NULL,
        'phone', (SELECT c.phone FROM public.agency_worker_contacts c WHERE c.personnel_id = p.id AND c.vendor_id = vid),
        'email', (SELECT c.email FROM public.agency_worker_contacts c WHERE c.personnel_id = p.id AND c.vendor_id = vid),
        'added_at', p.created_at,
        'missing', COALESCE((SELECT jsonb_agg(jsonb_build_object('gap', g.gap, 'level', g.level) ORDER BY g.ord)
                               FROM public._profile_gaps_core('personnel', p.id, NULL) g WHERE g.gap NOT IN ('availability', 'work_auth', 'email')), '[]'::jsonb),
        'extras', public.agency_worker_extras(p.id),
        'sites', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'state', CASE WHEN a.status = 'pending' THEN 'pending' ELSE 'active' END) ORDER BY l.name)
                             FROM public.location_assignments a JOIN public.project_locations l ON l.id = a.location_id
                            WHERE a.personnel_id = p.id AND (a.status = 'pending' OR (a.status = 'active' AND (a.unassigned_at IS NULL OR a.unassigned_at > now())))), '[]'::jsonb),
        'link', (SELECT jsonb_build_object('created_at', r.created_at, 'opened_at', r.opened_at, 'completed_at', r.completed_at, 'expires_at', r.expires_at)
                   FROM public.profile_update_requests r WHERE r.entity_type = 'personnel' AND r.entity_id = p.id ORDER BY r.created_at DESC LIMIT 1)
      ) ORDER BY p.last_name, p.first_name)
      FROM public.personnel p WHERE p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND p.status <> 'do_not_hire'), '[]'::jsonb),
    'in_review', (SELECT count(*) FROM public.agency_team_requests r WHERE r.vendor_id = vid AND r.status = 'review'));
END $function$;