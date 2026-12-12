
-- Agency admin invitations: when the invite went out and until when it can be used.
ALTER TABLE public.agency_portal_users
  ADD COLUMN IF NOT EXISTS invite_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS invite_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS invite_language text,
  ADD COLUMN IF NOT EXISTS invite_email_ok boolean,
  ADD COLUMN IF NOT EXISTS invite_text_ok boolean;

-- Agency worker onboarding: what the worker acknowledged on the agency-branded form. The agency is the employer.
CREATE TABLE public.agency_worker_onboarding (
  personnel_id uuid PRIMARY KEY REFERENCES public.personnel(id) ON DELETE CASCADE,
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  employer_ack_at timestamptz,
  site_terms_version text,
  site_terms_accepted_at timestamptz,
  text_scope text,
  text_consent_at timestamptz,
  language text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_worker_onboarding_vendor ON public.agency_worker_onboarding (vendor_id);
REVOKE ALL ON public.agency_worker_onboarding FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.agency_worker_onboarding TO authenticated;
GRANT ALL ON public.agency_worker_onboarding TO service_role;
ALTER TABLE public.agency_worker_onboarding ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff read agency worker onboarding" ON public.agency_worker_onboarding FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))));
CREATE POLICY agency_portal_no_direct_access ON public.agency_worker_onboarding AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid())))) WITH CHECK (NOT (SELECT public.is_agency_portal_user((SELECT auth.uid()))));

-- What the agency worker form shows the worker about themself (after the phone code). NULL for anyone who is not a staffing-agency worker.
CREATE OR REPLACE FUNCTION public.agency_worker_form(p_personnel uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object(
    'first_name', p.first_name, 'last_name', p.last_name,
    'email', CASE WHEN NULLIF(btrim(p.email), '') IS NULL OR p.email LIKE '%@no-email.%' THEN NULL ELSE p.email END,
    'zip', NULLIF(btrim(p.zip), ''), 'gender', CASE WHEN p.gender IN ('male', 'female') THEN p.gender END,
    'shirt_size', NULLIF(btrim(p.shirt_size), ''), 'boot_size', NULLIF(btrim(p.boot_size), ''),
    'phone_last4', right(public.normalize_phone(p.phone), 4),
    'has_photo', (NULLIF(CASE WHEN p.photo_url LIKE 'https://ui-avatars.com/%' THEN '' ELSE p.photo_url END, '') IS NOT NULL AND p.biometric_consent_at IS NOT NULL),
    'employer_ack', o.employer_ack_at IS NOT NULL, 'site_terms', o.site_terms_accepted_at IS NOT NULL,
    'text_consent', o.text_consent_at IS NOT NULL AND NOT COALESCE(p.sms_opted_out, false),
    'completed_at', o.completed_at)
  FROM public.personnel p JOIN public.vendors v ON v.id = p.vendor_id AND v.is_staffing_agency AND v.deleted_at IS NULL
  LEFT JOIN public.agency_worker_onboarding o ON o.personnel_id = p.id
  WHERE p.id = p_personnel AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND public.personnel_kind(p.id) = 'agency';
$fn$;

-- Legal name, email and home ZIP typed by the worker. The email also becomes the agency's own contact entry.
CREATE OR REPLACE FUNCTION public.agency_worker_form_save(p_personnel uuid, p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid; v_err text[] := '{}';
  v_first text := NULLIF(btrim(regexp_replace(COALESCE(p->>'first_name', ''), '\s+', ' ', 'g')), '');
  v_last text := NULLIF(btrim(regexp_replace(COALESCE(p->>'last_name', ''), '\s+', ' ', 'g')), '');
  v_email text := lower(NULLIF(btrim(p->>'email'), ''));
  v_zip text := NULLIF(btrim(p->>'zip'), '');
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  IF public.agency_worker_form(p_personnel) IS NULL THEN RAISE EXCEPTION 'Not available for this profile'; END IF;
  SELECT vendor_id INTO vid FROM public.personnel WHERE id = p_personnel;
  IF p ? 'first_name' OR p ? 'last_name' THEN
    IF v_first IS NULL OR v_last IS NULL OR length(v_first) > 60 OR length(v_last) > 60 OR v_first ~ '[0-9@<>]' OR v_last ~ '[0-9@<>]' THEN v_err := array_append(v_err, 'name');
    ELSE UPDATE public.personnel SET first_name = v_first, last_name = v_last WHERE id = p_personnel AND (first_name IS DISTINCT FROM v_first OR last_name IS DISTINCT FROM v_last);
    END IF;
  END IF;
  IF v_zip IS NOT NULL THEN
    IF v_zip !~ '^\d{5}$' THEN v_err := array_append(v_err, 'zip');
    ELSE UPDATE public.personnel SET zip = v_zip WHERE id = p_personnel AND zip IS DISTINCT FROM v_zip; END IF;
  END IF;
  IF v_email IS NOT NULL THEN
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(v_email) > 255 OR v_email LIKE '%@no-email.%' THEN v_err := array_append(v_err, 'email');
    ELSE
      BEGIN
        UPDATE public.personnel SET email = v_email WHERE id = p_personnel AND lower(COALESCE(email, '')) IS DISTINCT FROM v_email;
        INSERT INTO public.agency_worker_contacts (personnel_id, vendor_id, email) VALUES (p_personnel, vid, v_email)
        ON CONFLICT (personnel_id) DO UPDATE SET email = EXCLUDED.email, updated_at = now() WHERE public.agency_worker_contacts.vendor_id = EXCLUDED.vendor_id;
      EXCEPTION WHEN OTHERS THEN v_err := array_append(v_err, 'email');
      END;
    END IF;
  END IF;
  RETURN jsonb_build_object('errors', to_jsonb(v_err), 'form', public.agency_worker_form(p_personnel));
END $fn$;

-- Final confirm step. Everything the form requires must be on file; nothing here touches tax, bank or pay data.
CREATE OR REPLACE FUNCTION public.agency_worker_form_submit(p_personnel uuid, p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE f jsonb := public.agency_worker_form(p_personnel); x jsonb; vid uuid; v_missing text[] := '{}';
  v_text boolean := COALESCE((p->>'text_consent')::boolean, false); v_lang text := CASE WHEN p->>'language' = 'es' THEN 'es' ELSE 'en' END; v_now timestamptz := now();
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  IF f IS NULL THEN RAISE EXCEPTION 'Not available for this profile'; END IF;
  x := public.agency_worker_extras(p_personnel);
  IF NULLIF(f->>'first_name', '') IS NULL OR NULLIF(f->>'last_name', '') IS NULL THEN v_missing := array_append(v_missing, 'name'); END IF;
  IF f->>'email' IS NULL THEN v_missing := array_append(v_missing, 'email'); END IF;
  IF f->>'zip' IS NULL THEN v_missing := array_append(v_missing, 'zip'); END IF;
  IF f->>'gender' IS NULL THEN v_missing := array_append(v_missing, 'sex'); END IF;
  IF f->>'shirt_size' IS NULL THEN v_missing := array_append(v_missing, 'shirt_size'); END IF;
  IF f->>'boot_size' IS NULL THEN v_missing := array_append(v_missing, 'boot_size'); END IF;
  IF NOT (f->>'has_photo')::boolean THEN v_missing := array_append(v_missing, 'photo'); END IF;
  IF x IS NULL OR jsonb_typeof(x->'emergency') <> 'object' THEN v_missing := array_append(v_missing, 'emergency'); END IF;
  IF x IS NULL OR jsonb_array_length(x->'languages') = 0 THEN v_missing := array_append(v_missing, 'languages'); END IF;
  IF NOT COALESCE((p->>'employer_ack')::boolean, false) THEN v_missing := array_append(v_missing, 'employer_ack'); END IF;
  IF NOT COALESCE((p->>'site_terms')::boolean, false) THEN v_missing := array_append(v_missing, 'site_terms'); END IF;
  IF array_length(v_missing, 1) > 0 THEN RETURN jsonb_build_object('ok', false, 'missing', to_jsonb(v_missing), 'form', f); END IF;
  SELECT vendor_id INTO vid FROM public.personnel WHERE id = p_personnel;
  INSERT INTO public.agency_worker_onboarding (personnel_id, vendor_id, employer_ack_at, site_terms_version, site_terms_accepted_at, text_scope, text_consent_at, language, completed_at)
  VALUES (p_personnel, vid, v_now, 'agency-site-v1-2026-12', v_now, CASE WHEN v_text THEN 'project' END, CASE WHEN v_text THEN v_now END, v_lang, v_now)
  ON CONFLICT (personnel_id) DO UPDATE SET vendor_id = EXCLUDED.vendor_id, employer_ack_at = v_now, site_terms_version = EXCLUDED.site_terms_version, site_terms_accepted_at = v_now,
    text_scope = COALESCE(EXCLUDED.text_scope, public.agency_worker_onboarding.text_scope), text_consent_at = COALESCE(EXCLUDED.text_consent_at, public.agency_worker_onboarding.text_consent_at),
    language = v_lang, completed_at = COALESCE(public.agency_worker_onboarding.completed_at, v_now), updated_at = v_now;
  -- Project-notification consent only. Recruiting senders skip agency workers whatever this says.
  IF v_text THEN
    UPDATE public.personnel SET sms_consent_at = v_now, sms_consent_version = public.current_consent_versions()->'sms'->>0 WHERE id = p_personnel;
  END IF;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, success, metadata)
  VALUES (NULL, '', 'agency_worker_onboarding_submitted', 'personnel', p_personnel, true, jsonb_build_object('vendor_id', vid, 'text_consent', v_text, 'language', v_lang));
  RETURN jsonb_build_object('ok', true, 'form', public.agency_worker_form(p_personnel));
END $fn$;

REVOKE ALL ON FUNCTION public.agency_worker_form(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agency_worker_form_save(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_worker_form(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_save(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_worker_form_submit(uuid, jsonb) TO service_role;

-- A vendor marked as a staffing agency is one even with a single worker: recruiting messages skip its people.
CREATE OR REPLACE FUNCTION public.recruiting_blocked(p_phones text[] DEFAULT '{}'::text[], p_emails text[] DEFAULT '{}'::text[], p_personnel_ids uuid[] DEFAULT '{}'::uuid[], p_applicant_ids uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH np AS (SELECT DISTINCT right(regexp_replace(x, '\D', '', 'g'), 10) AS d FROM unnest(COALESCE(p_phones, '{}')) x WHERE length(regexp_replace(x, '\D', '', 'g')) >= 10),
  ne AS (SELECT DISTINCT lower(btrim(x)) AS e FROM unnest(COALESCE(p_emails, '{}')) x WHERE btrim(COALESCE(x, '')) <> ''),
  ag AS (SELECT q.vendor_id FROM public.personnel q WHERE q.vendor_id IS NOT NULL AND q.deleted_at IS NULL AND q.merged_into_id IS NULL GROUP BY 1 HAVING count(*) > 1
         UNION SELECT v.id FROM public.vendors v WHERE v.is_staffing_agency),
  staff AS (SELECT DISTINCT r.user_id FROM public.user_roles r WHERE r.role IN ('admin'::public.app_role, 'manager'::public.app_role, 'accounting'::public.app_role, 'user'::public.app_role)),
  bad AS (
    SELECT p.id, p.applicant_id, right(regexp_replace(COALESCE(p.phone, ''), '\D', '', 'g'), 10) AS d, lower(btrim(COALESCE(p.email, ''))) AS e
      FROM public.personnel p LEFT JOIN staff st ON st.user_id = p.user_id LEFT JOIN ag ON ag.vendor_id = p.vendor_id
     WHERE p.deleted_at IS NULL AND p.merged_into_id IS NULL
       AND (st.user_id IS NOT NULL OR p.employer_customer_id IS NOT NULL OR ag.vendor_id IS NOT NULL))
  SELECT jsonb_build_object(
    'phones', COALESCE((SELECT jsonb_agg(DISTINCT np.d) FROM np JOIN bad ON bad.d = np.d AND length(bad.d) = 10), '[]'::jsonb),
    'emails', COALESCE((SELECT jsonb_agg(DISTINCT ne.e) FROM ne JOIN bad ON bad.e = ne.e), '[]'::jsonb),
    'personnel', COALESCE((SELECT jsonb_agg(DISTINCT bad.id) FROM bad WHERE bad.id = ANY (COALESCE(p_personnel_ids, '{}'))), '[]'::jsonb),
    'applicants', COALESCE((SELECT jsonb_agg(DISTINCT a.id) FROM public.applicants a JOIN bad ON (bad.applicant_id = a.id
         OR (length(bad.d) = 10 AND bad.d = right(regexp_replace(COALESCE(a.phone, ''), '\D', '', 'g'), 10))
         OR (bad.e <> '' AND bad.e = lower(btrim(COALESCE(a.email, '')))))
       WHERE a.id = ANY (COALESCE(p_applicant_ids, '{}'))), '[]'::jsonb));
$function$;

-- Team list: site terms and text consent belong to the agency form, not the FF profile items.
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
        'missing', COALESCE((SELECT jsonb_agg(jsonb_build_object('gap', g.gap, 'level', g.level) ORDER BY g.ord)
                               FROM public._profile_gaps_core('personnel', p.id, NULL) g WHERE g.gap NOT IN ('availability', 'work_auth', 'email', 'terms', 'sms_consent')), '[]'::jsonb),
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

CREATE OR REPLACE FUNCTION public.agency_worker_extras(p_personnel uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.personnel_kind(p.id) <> 'agency' THEN NULL ELSE jsonb_build_object(
    'emergency', (SELECT jsonb_build_object('name', e.contact_name, 'relationship', e.relationship, 'phone', e.phone)
                    FROM public.emergency_contacts e WHERE e.personnel_id = p.id ORDER BY e.is_primary DESC NULLS LAST, e.created_at LIMIT 1),
    'languages', COALESCE((SELECT jsonb_agg(l.language ORDER BY l.language) FROM public.personnel_languages l WHERE l.personnel_id = p.id), '[]'::jsonb),
    'certifications', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.certification_name, 'organization', c.issuing_organization, 'expiry_date', c.expiry_date, 'has_file', NULLIF(c.document_url, '') IS NOT NULL) ORDER BY c.created_at)
                                  FROM public.personnel_certifications c WHERE c.personnel_id = p.id), '[]'::jsonb),
    'id_on_file', EXISTS (SELECT 1 FROM public.personnel_documents d WHERE d.personnel_id = p.id AND d.document_type = 'government_id')) END
  FROM public.personnel p WHERE p.id = p_personnel AND p.deleted_at IS NULL;
$function$;

CREATE OR REPLACE FUNCTION public.personnel_kinds()
 RETURNS TABLE(person_id uuid, kind text, employer text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH ag AS (SELECT q.vendor_id FROM public.personnel q WHERE q.vendor_id IS NOT NULL AND q.deleted_at IS NULL AND q.merged_into_id IS NULL GROUP BY 1 HAVING count(*) > 1
         UNION SELECT v.id FROM public.vendors v WHERE v.is_staffing_agency),
  staff AS (SELECT DISTINCT r.user_id FROM public.user_roles r WHERE r.role IN ('admin'::public.app_role, 'manager'::public.app_role, 'accounting'::public.app_role, 'user'::public.app_role))
  SELECT p.id,
         CASE WHEN st.user_id IS NOT NULL THEN 'office' WHEN p.employer_customer_id IS NOT NULL THEN 'customer' WHEN ag.vendor_id IS NOT NULL THEN 'agency' ELSE 'contract' END,
         CASE WHEN st.user_id IS NOT NULL THEN NULL WHEN p.employer_customer_id IS NOT NULL THEN COALESCE(NULLIF(btrim(c.company), ''), c.name) WHEN ag.vendor_id IS NOT NULL THEN v.name END
    FROM public.personnel p
    LEFT JOIN staff st ON st.user_id = p.user_id
    LEFT JOIN ag ON ag.vendor_id = p.vendor_id
    LEFT JOIN public.customers c ON c.id = p.employer_customer_id
    LEFT JOIN public.vendors v ON v.id = p.vendor_id
   WHERE p.deleted_at IS NULL AND (SELECT public.is_office_staff((SELECT auth.uid())));
$function$;
