-- Agency workers' "profile incomplete" markers (owner decision, Dec 12 2026):
-- FRG employee items never count as missing for agency workers; the only profile gap is the photo (it blocks badge
-- printing). Their other required items are tracked as the agency form's status (complete / incomplete).

CREATE OR REPLACE FUNCTION public.agency_worker_form_complete(p_personnel uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.agency_worker_onboarding o WHERE o.personnel_id = p_personnel AND o.completed_at IS NOT NULL)
     AND COALESCE(array_remove(public.agency_worker_form_missing(p_personnel), 'photo'), '{}') = '{}'::text[];
$function$;
REVOKE ALL ON FUNCTION public.agency_worker_form_complete(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_complete(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public._profile_gaps_core(p_type text, p_id uuid, p_posting_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(gap text, level text, reason text, ord integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH v AS (SELECT public.current_consent_versions() AS j),
  -- Agency workers are not FRG employees: the only profile gap that counts for them is the photo (it blocks badge printing).
  k AS (SELECT (p_type = 'personnel' AND COALESCE(public.personnel_kind(p_id) = 'agency', false)) AS agency),
  tpl AS (
    SELECT COALESCE((SELECT COALESCE((t.settings->'coreFields'->>'profilePicture')::boolean, false)
                        AND COALESCE((t.settings->>'requireProfilePhoto')::boolean, true)
                       FROM public.job_postings jp JOIN public.application_form_templates t ON t.id = jp.form_template_id
                      WHERE jp.id = p_posting_id), false) AS photo_required
  ), s AS (
    SELECT (NULLIF(a.photo_url, '') IS NOT NULL) AS has_photo,
           (a.biometric_consent_at IS NOT NULL) AS bio_any,
           COALESCE(a.biometric_consent_at IS NOT NULL AND v.j->'biometric' ? a.biometric_consent_version, false) AS bio_cur,
           (a.sms_consent_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = a.id AND x.sms_consent)) AS sms_any,
           COALESCE(a.sms_consent_at IS NOT NULL AND v.j->'sms' ? a.sms_consent_version, false) AS sms_cur,
           COALESCE(a.sms_opted_out, false) AS opted,
           (a.terms_accepted_at IS NOT NULL) AS terms_any,
           COALESCE(a.terms_accepted_at IS NOT NULL AND v.j->'terms' ? a.terms_version, false) AS terms_cur,
           (NULLIF(btrim(a.email), '') IS NOT NULL AND a.email NOT LIKE '%@no-email.fairfieldrg.com') AS has_email,
           (NULLIF(btrim(a.home_zip), '') IS NOT NULL) AS has_zip,
           true AS tracks_av, a.availability_updated_at AS av_at,
           EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = a.id AND NULLIF(x.answers->>'work_auth', '') IS NOT NULL) AS wa,
           COALESCE(a.gender IN ('male', 'female'), false) AS has_sex,
           (NULLIF(btrim(a.shirt_size), '') IS NOT NULL OR EXISTS (SELECT 1 FROM public.personnel pp WHERE pp.applicant_id = a.id AND NULLIF(btrim(pp.shirt_size), '') IS NOT NULL)) AS has_shirt,
           (NULLIF(btrim(a.boot_size), '') IS NOT NULL OR EXISTS (SELECT 1 FROM public.personnel pp WHERE pp.applicant_id = a.id AND NULLIF(btrim(pp.boot_size), '') IS NOT NULL)) AS has_boot
      FROM public.applicants a CROSS JOIN v
     WHERE p_type = 'applicant' AND a.id = p_id
    UNION ALL
    SELECT (COALESCE(NULLIF(CASE WHEN p.photo_url LIKE 'https://ui-avatars.com/%' THEN '' ELSE p.photo_url END, ''), NULLIF(a.photo_url, '')) IS NOT NULL),
           (p.biometric_consent_at IS NOT NULL OR a.biometric_consent_at IS NOT NULL),
           COALESCE(p.biometric_consent_at IS NOT NULL AND v.j->'biometric' ? p.biometric_consent_version, false)
             OR COALESCE(a.biometric_consent_at IS NOT NULL AND v.j->'biometric' ? a.biometric_consent_version, false),
           (p.sms_consent_at IS NOT NULL OR a.sms_consent_at IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND x.sms_consent)),
           COALESCE(p.sms_consent_at IS NOT NULL AND v.j->'sms' ? p.sms_consent_version, false)
             OR COALESCE(a.sms_consent_at IS NOT NULL AND v.j->'sms' ? a.sms_consent_version, false),
           (COALESCE(p.sms_opted_out, false) OR COALESCE(a.sms_opted_out, false)),
           (p.terms_accepted_at IS NOT NULL OR a.terms_accepted_at IS NOT NULL),
           COALESCE(p.terms_accepted_at IS NOT NULL AND v.j->'terms' ? p.terms_version, false)
             OR COALESCE(a.terms_accepted_at IS NOT NULL AND v.j->'terms' ? a.terms_version, false),
           (NULLIF(btrim(p.email), '') IS NOT NULL AND p.email NOT LIKE '%@no-email.fairfieldrg.com'),
           (COALESCE(NULLIF(btrim(p.zip), ''), NULLIF(btrim(a.home_zip), '')) IS NOT NULL),
           (p.applicant_id IS NOT NULL), a.availability_updated_at,
           (p.applicant_id IS NULL OR p.work_authorization_type IS NOT NULL OR NULLIF(btrim(p.citizenship_status), '') IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.applications x WHERE x.applicant_id = p.applicant_id AND NULLIF(x.answers->>'work_auth', '') IS NOT NULL))
      , COALESCE(COALESCE(p.gender, a.gender) IN ('male', 'female'), false),
            (COALESCE(NULLIF(btrim(p.shirt_size), ''), NULLIF(btrim(a.shirt_size), '')) IS NOT NULL),
            (COALESCE(NULLIF(btrim(p.boot_size), ''), NULLIF(btrim(a.boot_size), '')) IS NOT NULL)
       FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id CROSS JOIN v
     WHERE p_type = 'personnel' AND p.id = p_id
  )
  SELECT g.gap, g.level, g.reason, g.ord
    FROM s CROSS JOIN tpl CROSS JOIN k CROSS JOIN LATERAL (VALUES
      ('photo', CASE WHEN k.agency OR tpl.photo_required THEN 'required' ELSE 'recommended' END, CASE WHEN k.agency THEN 'No photo (needed to print a badge)' ELSE 'No profile photo' END, 1, NOT s.has_photo),
      ('biometric_consent', CASE WHEN tpl.photo_required THEN 'required' ELSE 'recommended' END,
         CASE WHEN s.bio_any THEN 'Biometric consent is an older version' ELSE 'Photo on file without biometric consent' END, 2, s.has_photo AND NOT s.bio_cur),
      ('terms', 'required', CASE WHEN s.terms_any THEN 'Terms accepted on an older version' ELSE 'Current terms not accepted' END, 3, NOT s.terms_cur),
      ('zip', 'required', 'No home ZIP', 4, NOT s.has_zip),
      ('availability', 'recommended', CASE WHEN s.av_at IS NULL THEN 'Availability unknown' ELSE 'Availability not updated in 30 days' END, 5,
         s.tracks_av AND (s.av_at IS NULL OR s.av_at < now() - interval '30 days')),
      ('sms_consent', 'optional', CASE WHEN s.sms_any THEN 'Text consent is an older version' ELSE 'No text consent' END, 6, NOT s.opted AND NOT s.sms_cur),
      ('email', 'optional', 'No email (needed for onboarding)', 7, NOT s.has_email),
      ('work_auth', 'optional', 'Work authorization not answered', 8, NOT s.wa),
      ('sex', 'optional', 'Sex not answered', 9, NOT s.has_sex),
      ('shirt_size', 'optional', 'No shirt size', 10, NOT s.has_shirt),
      ('boot_size', 'optional', 'No boot size', 11, NOT s.has_boot)
    ) AS g(gap, level, reason, ord, missing)
   WHERE g.missing AND (NOT k.agency OR g.gap = 'photo')
$function$;

CREATE OR REPLACE FUNCTION public.agency_team_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        -- Owner rule: the photo is the only profile item shown as missing; everything else is the agency form's own status.
        'missing', CASE WHEN 'photo' = ANY(COALESCE(public.agency_worker_form_missing(p.id), '{}')) THEN jsonb_build_array(jsonb_build_object('gap', 'photo', 'level', 'required')) ELSE '[]'::jsonb END,
        'form_complete', public.agency_worker_form_complete(p.id),
        'extras', public.agency_worker_extras(p.id),
        'onboarding', (SELECT jsonb_build_object('completed_at', o.completed_at) FROM public.agency_worker_onboarding o WHERE o.personnel_id = p.id),
        'sites', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'state', CASE WHEN a.status = 'pending' THEN 'pending' ELSE 'active' END) ORDER BY l.name)
                             FROM public.location_assignments a JOIN public.project_locations l ON l.id = a.location_id
                            WHERE a.personnel_id = p.id AND (a.status = 'pending' OR (a.status = 'active' AND (a.unassigned_at IS NULL OR a.unassigned_at > now())))), '[]'::jsonb),
        'link', (SELECT jsonb_build_object('created_at', r.created_at, 'opened_at', r.opened_at, 'completed_at', r.completed_at, 'expires_at', r.expires_at)
                   FROM public.profile_update_requests r WHERE r.entity_type = 'personnel' AND r.entity_id = p.id ORDER BY r.created_at DESC LIMIT 1)
      ) ORDER BY p.last_name, p.first_name)
      FROM public.personnel p WHERE p.vendor_id = vid AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND p.status <> 'do_not_hire'), '[]'::jsonb),
    'in_review', (SELECT count(*) FROM public.agency_team_requests r WHERE r.vendor_id = vid AND r.status = 'review'));
END $function$;

CREATE OR REPLACE FUNCTION public.agency_proposals_staff(p_vendor uuid DEFAULT NULL::uuid, p_location uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RETURN '[]'::jsonb; END IF;
  IF p_vendor IS NULL AND p_location IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x.id, 'task_order_id', t.id, 'task_order_number', t.number, 'vendor_id', t.vendor_id, 'vendor_name', v.name,
      'location_id', t.location_id, 'location_name', l.name, 'personnel_id', x.personnel_id, 'name', btrim(p.first_name || ' ' || p.last_name),
      'position', x.position_label, 'status', x.status, 'proposed_at', x.proposed_at, 'decided_at', x.decided_at, 'decision_reason', x.decision_reason, 'shared_note', x.shared_note,
      'roster', CASE WHEN x.status = 'approved' THEN public._agency_roster_state(t.location_id, x.personnel_id) END,
      'unassign_requested_at', CASE WHEN x.status = 'approved' THEN x.unassign_requested_at END, 'unassign_note', x.unassign_note,
      'profile_missing', COALESCE((SELECT jsonb_agg(g.gap ORDER BY g.ord) FROM public._profile_gaps_core('personnel', x.personnel_id, NULL) g WHERE g.level = 'required' AND g.gap NOT IN ('availability', 'work_auth', 'email')), '[]'::jsonb),
      'form_complete', public.agency_worker_form_complete(x.personnel_id),
      'requirements', public._agency_worker_reqs(t.id, x.personnel_id, x.attested, x.ff_checks))
      ORDER BY (x.status = 'proposed') DESC, (x.unassign_requested_at IS NOT NULL AND x.status = 'approved') DESC, x.proposed_at DESC)
    FROM public.agency_proposals x JOIN public.agency_task_orders t ON t.id = x.task_order_id JOIN public.vendors v ON v.id = t.vendor_id
    JOIN public.project_locations l ON l.id = t.location_id JOIN public.personnel p ON p.id = x.personnel_id
    WHERE (p_vendor IS NULL OR t.vendor_id = p_vendor) AND (p_location IS NULL OR t.location_id = p_location) AND x.status <> 'withdrawn'), '[]'::jsonb);
END $function$;

-- Vendor Agency tab (office staff): each worker's agency form status and whether the photo is missing. Nothing else.
CREATE OR REPLACE FUNCTION public.agency_team_status(p_vendor uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id,
           'form_complete', public.agency_worker_form_complete(p.id),
           'missing_photo', NULLIF(CASE WHEN p.photo_url LIKE 'https://ui-avatars.com/%' THEN '' ELSE p.photo_url END, '') IS NULL)), '[]'::jsonb)
    FROM public.personnel p
   WHERE p.vendor_id = p_vendor AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND (SELECT public._is_staff_manager());
$function$;
REVOKE ALL ON FUNCTION public.agency_team_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_team_status(uuid) TO authenticated, service_role;
