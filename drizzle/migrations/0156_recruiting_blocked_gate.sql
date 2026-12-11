CREATE OR REPLACE FUNCTION public.recruiting_blocked(p_phones text[] DEFAULT '{}', p_emails text[] DEFAULT '{}', p_personnel_ids uuid[] DEFAULT '{}', p_applicant_ids uuid[] DEFAULT '{}')
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH np AS (SELECT DISTINCT right(regexp_replace(x, '\D', '', 'g'), 10) AS d FROM unnest(COALESCE(p_phones, '{}')) x WHERE length(regexp_replace(x, '\D', '', 'g')) >= 10),
  ne AS (SELECT DISTINCT lower(btrim(x)) AS e FROM unnest(COALESCE(p_emails, '{}')) x WHERE btrim(COALESCE(x, '')) <> ''),
  ag AS (SELECT q.vendor_id FROM public.personnel q WHERE q.vendor_id IS NOT NULL AND q.deleted_at IS NULL AND q.merged_into_id IS NULL GROUP BY 1 HAVING count(*) > 1),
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
$$;
REVOKE ALL ON FUNCTION public.recruiting_blocked(text[], text[], uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recruiting_blocked(text[], text[], uuid[], uuid[]) TO service_role;