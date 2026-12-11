CREATE OR REPLACE FUNCTION public.vendors_page(p_tab text DEFAULT 'agency', p_search text DEFAULT '', p_status text DEFAULT 'all', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH live AS (SELECT id, vendor_id, linked_vendor_id FROM public.personnel WHERE deleted_at IS NULL AND merged_into_id IS NULL),
  agency AS (SELECT vendor_id AS v_id, count(*) AS n FROM live WHERE vendor_id IS NOT NULL GROUP BY 1),
  linked AS (SELECT v_id, count(DISTINCT id) AS n FROM (SELECT vendor_id AS v_id, id FROM live WHERE vendor_id IS NOT NULL UNION ALL SELECT linked_vendor_id, id FROM live WHERE linked_vendor_id IS NOT NULL) x GROUP BY 1),
  base AS (
    SELECT v.id, v.name, v.email, v.phone, v.company, v.specialty, v.status::text AS status, v.vendor_type::text AS vendor_type, v.onboarding_status, v.created_at,
           COALESCE(l.n, 0) AS people,
           CASE WHEN COALESCE(a.n, 0) > 1 THEN 'agency'
                WHEN COALESCE(l.n, 0) = 1 OR v.vendor_type::text = 'personnel' THEN 'individual'
                WHEN v.vendor_type::text = 'supplier' THEN 'supplier' ELSE 'other' END AS tab
      FROM public.vendors v LEFT JOIN agency a ON a.v_id = v.id LEFT JOIN linked l ON l.v_id = v.id
     WHERE v.deleted_at IS NULL AND v.merged_into_id IS NULL),
  s AS (SELECT lower(btrim(COALESCE(p_search, ''))) AS q, regexp_replace(COALESCE(p_search, ''), '\D', '', 'g') AS digits),
  flt AS (
    SELECT b.*, ((b.tab = 'agency' AND b.vendor_type <> 'contractor') OR (b.tab = 'individual' AND b.vendor_type = 'supplier')) AS needs_review
      FROM base b, s
     WHERE (COALESCE(p_status, 'all') = 'all' OR b.status = p_status)
       AND (s.q = '' OR position(s.q in lower(b.name)) > 0 OR position(s.q in lower(COALESCE(b.email, ''))) > 0 OR position(s.q in lower(COALESCE(b.company, ''))) > 0
            OR position(s.q in lower(COALESCE(b.specialty, ''))) > 0
            OR (length(s.digits) >= 3 AND position(s.digits in regexp_replace(COALESCE(b.phone, ''), '\D', '', 'g')) > 0))),
  pg AS (SELECT * FROM flt WHERE tab = p_tab ORDER BY lower(name), id LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100) OFFSET GREATEST(COALESCE(p_offset, 0), 0))
  SELECT jsonb_build_object(
    'rows', COALESCE((SELECT jsonb_agg(to_jsonb(pg) ORDER BY lower(pg.name), pg.id) FROM pg), '[]'::jsonb),
    'total', (SELECT count(*) FROM flt WHERE tab = p_tab),
    'tabs', (SELECT jsonb_build_object('agency', count(*) FILTER (WHERE tab = 'agency'), 'individual', count(*) FILTER (WHERE tab = 'individual'),
                                       'supplier', count(*) FILTER (WHERE tab = 'supplier'), 'other', count(*) FILTER (WHERE tab = 'other')) FROM flt),
    'needs_review', (SELECT count(*) FROM flt WHERE needs_review),
    'active', (SELECT count(*) FROM base WHERE status = 'active'),
    'inactive', (SELECT count(*) FROM base WHERE status = 'inactive'),
    'all', (SELECT count(*) FROM base));
$$;
REVOKE ALL ON FUNCTION public.vendors_page(text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vendors_page(text, text, text, integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.personnel_kind(p_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
           WHEN p.user_id IS NOT NULL AND public.is_office_staff(p.user_id) THEN 'office'
           WHEN p.employer_customer_id IS NOT NULL THEN 'customer'
           WHEN p.vendor_id IS NOT NULL AND (SELECT count(*) FROM public.personnel q WHERE q.vendor_id = p.vendor_id AND q.deleted_at IS NULL AND q.merged_into_id IS NULL) > 1 THEN 'agency'
           ELSE 'contract' END
    FROM public.personnel p WHERE p.id = p_id;
$$;
REVOKE ALL ON FUNCTION public.personnel_kind(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_kind(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.personnel_kinds()
RETURNS TABLE (person_id uuid, kind text, employer text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH ag AS (SELECT q.vendor_id FROM public.personnel q WHERE q.vendor_id IS NOT NULL AND q.deleted_at IS NULL AND q.merged_into_id IS NULL GROUP BY 1 HAVING count(*) > 1),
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
$$;
REVOKE ALL ON FUNCTION public.personnel_kinds() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_kinds() TO authenticated, service_role;