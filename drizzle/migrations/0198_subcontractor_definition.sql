-- How many name words (3+ letters, accents ignored, prefixes count) two names share.
CREATE OR REPLACE FUNCTION public._name_tokens_shared(a text, b text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT count(*)::int
    FROM (SELECT DISTINCT x FROM regexp_split_to_table(lower(translate(regexp_replace(btrim(COALESCE(a, '')), '[^[:alpha:] ]', '', 'g'), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')), '\s+') x WHERE length(x) >= 3) ta
   WHERE EXISTS (SELECT 1 FROM regexp_split_to_table(lower(translate(regexp_replace(btrim(COALESCE(b, '')), '[^[:alpha:] ]', '', 'g'), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')), '\s+') y
                  WHERE length(y) >= 3 AND (ta.x = y OR ta.x LIKE y || '%' OR y LIKE ta.x || '%'));
$$;

-- Owner rule (Dec 12 2026): a subcontractor worker is a person whose vendor_id points to a company vendor that is
-- not the person themselves. No head count. "Themselves" = their own linked vendor record, a vendor of type
-- personnel, or a vendor carrying their own name. A vendor with the agency portal enabled is always a company.
CREATE OR REPLACE FUNCTION public._is_subcontractor_link(p_first text, p_last text, p_linked uuid, v_id uuid, v_name text, v_type text, v_portal boolean)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT v_id IS NOT NULL AND (COALESCE(v_portal, false)
         OR NOT (COALESCE(p_linked = v_id, false) OR COALESCE(v_type, '') = 'personnel'
                 OR public._name_tokens_shared(v_name, concat_ws(' ', p_first, p_last)) >= 2));
$$;
REVOKE ALL ON FUNCTION public._name_tokens_shared(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._is_subcontractor_link(text, text, uuid, uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._name_tokens_shared(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._is_subcontractor_link(text, text, uuid, uuid, text, text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.personnel_kind(p_id uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE
           WHEN p.user_id IS NOT NULL AND public.is_office_staff(p.user_id) THEN 'office'
           WHEN p.employer_customer_id IS NOT NULL THEN 'customer'
           WHEN EXISTS (SELECT 1 FROM public.vendors v WHERE v.id = p.vendor_id
                         AND public._is_subcontractor_link(p.first_name, p.last_name, p.linked_vendor_id, v.id, v.name, v.vendor_type::text, v.is_staffing_agency)) THEN 'agency'
           ELSE 'contract' END
    FROM public.personnel p WHERE p.id = p_id;
$function$;

CREATE OR REPLACE FUNCTION public.personnel_kinds()
 RETURNS TABLE(person_id uuid, kind text, employer text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH staff AS (SELECT DISTINCT r.user_id FROM public.user_roles r WHERE r.role IN ('admin'::public.app_role, 'manager'::public.app_role, 'accounting'::public.app_role, 'user'::public.app_role)),
  x AS (
    SELECT p.id, p.employer_customer_id, st.user_id AS staff_id, v.name AS vname, COALESCE(NULLIF(btrim(c.company), ''), c.name) AS cname,
           public._is_subcontractor_link(p.first_name, p.last_name, p.linked_vendor_id, v.id, v.name, v.vendor_type::text, v.is_staffing_agency) AS sub
      FROM public.personnel p
      LEFT JOIN staff st ON st.user_id = p.user_id
      LEFT JOIN public.customers c ON c.id = p.employer_customer_id
      LEFT JOIN public.vendors v ON v.id = p.vendor_id
     WHERE p.deleted_at IS NULL AND (SELECT public.is_office_staff((SELECT auth.uid()))))
  SELECT x.id,
         CASE WHEN x.staff_id IS NOT NULL THEN 'office' WHEN x.employer_customer_id IS NOT NULL THEN 'customer' WHEN x.sub THEN 'agency' ELSE 'contract' END,
         CASE WHEN x.staff_id IS NOT NULL THEN NULL WHEN x.employer_customer_id IS NOT NULL THEN x.cname WHEN x.sub THEN x.vname END
    FROM x;
$function$;

CREATE OR REPLACE FUNCTION public.recruiting_blocked(p_phones text[] DEFAULT '{}'::text[], p_emails text[] DEFAULT '{}'::text[], p_personnel_ids uuid[] DEFAULT '{}'::uuid[], p_applicant_ids uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH np AS (SELECT DISTINCT right(regexp_replace(x, '\D', '', 'g'), 10) AS d FROM unnest(COALESCE(p_phones, '{}')) x WHERE length(regexp_replace(x, '\D', '', 'g')) >= 10),
  ne AS (SELECT DISTINCT lower(btrim(x)) AS e FROM unnest(COALESCE(p_emails, '{}')) x WHERE btrim(COALESCE(x, '')) <> ''),
  staff AS (SELECT DISTINCT r.user_id FROM public.user_roles r WHERE r.role IN ('admin'::public.app_role, 'manager'::public.app_role, 'accounting'::public.app_role, 'user'::public.app_role)),
  bad AS (
    SELECT p.id, p.applicant_id, right(regexp_replace(COALESCE(p.phone, ''), '\D', '', 'g'), 10) AS d, lower(btrim(COALESCE(p.email, ''))) AS e
      FROM public.personnel p LEFT JOIN staff st ON st.user_id = p.user_id LEFT JOIN public.vendors v ON v.id = p.vendor_id
     WHERE p.deleted_at IS NULL AND p.merged_into_id IS NULL
       AND (st.user_id IS NOT NULL OR p.employer_customer_id IS NOT NULL
            OR public._is_subcontractor_link(p.first_name, p.last_name, p.linked_vendor_id, v.id, v.name, v.vendor_type::text, v.is_staffing_agency)))
  SELECT jsonb_build_object(
    'phones', COALESCE((SELECT jsonb_agg(DISTINCT np.d) FROM np JOIN bad ON bad.d = np.d AND length(bad.d) = 10), '[]'::jsonb),
    'emails', COALESCE((SELECT jsonb_agg(DISTINCT ne.e) FROM ne JOIN bad ON bad.e = ne.e), '[]'::jsonb),
    'personnel', COALESCE((SELECT jsonb_agg(DISTINCT bad.id) FROM bad WHERE bad.id = ANY (COALESCE(p_personnel_ids, '{}'))), '[]'::jsonb),
    'applicants', COALESCE((SELECT jsonb_agg(DISTINCT a.id) FROM public.applicants a JOIN bad ON (bad.applicant_id = a.id
         OR (length(bad.d) = 10 AND bad.d = right(regexp_replace(COALESCE(a.phone, ''), '\D', '', 'g'), 10))
         OR (bad.e <> '' AND bad.e = lower(btrim(COALESCE(a.email, '')))))
       WHERE a.id = ANY (COALESCE(p_applicant_ids, '{}'))), '[]'::jsonb));
$function$;

CREATE OR REPLACE FUNCTION public.vendors_page(p_tab text DEFAULT 'agency'::text, p_search text DEFAULT ''::text, p_status text DEFAULT 'all'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH live AS (SELECT id, vendor_id, linked_vendor_id, first_name, last_name FROM public.personnel WHERE deleted_at IS NULL AND merged_into_id IS NULL),
  linked AS (SELECT v_id, count(DISTINCT id) AS n FROM (SELECT vendor_id AS v_id, id FROM live WHERE vendor_id IS NOT NULL UNION ALL SELECT linked_vendor_id, id FROM live WHERE linked_vendor_id IS NOT NULL) x GROUP BY 1),
  base AS (
    SELECT v.id, v.name, v.email, v.phone, v.company, v.specialty, v.status::text AS status, v.vendor_type::text AS vendor_type, v.onboarding_status, v.created_at,
           COALESCE(l.n, 0) AS people,
           CASE WHEN v.is_staffing_agency OR EXISTS (SELECT 1 FROM live q WHERE q.vendor_id = v.id
                       AND public._is_subcontractor_link(q.first_name, q.last_name, q.linked_vendor_id, v.id, v.name, v.vendor_type::text, v.is_staffing_agency)) THEN 'agency'
                WHEN COALESCE(l.n, 0) >= 1 OR v.vendor_type::text = 'personnel' THEN 'individual'
                WHEN v.vendor_type::text = 'supplier' THEN 'supplier' ELSE 'other' END AS tab
      FROM public.vendors v LEFT JOIN linked l ON l.v_id = v.id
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
$function$;

CREATE OR REPLACE FUNCTION public._agency_pay_refuse(p_personnel uuid, p_what text)
 RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a text; n text;
BEGIN
  IF p_personnel IS NULL THEN RETURN; END IF;
  a := public.personnel_agency_name(p_personnel);
  IF a IS NULL THEN RETURN; END IF;
  SELECT NULLIF(btrim(concat_ws(' ', first_name, last_name)), '') INTO n FROM public.personnel WHERE id = p_personnel;
  RAISE EXCEPTION '% works for the subcontractor % and is paid only through that subcontractor''s invoice. % is not allowed.', COALESCE(n, 'This person'), a, p_what USING ERRCODE = 'AG001';
END $function$;

CREATE OR REPLACE FUNCTION public.guard_agency_pay()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record;
BEGIN
  IF TG_TABLE_NAME = 'personnel_payments' THEN
    PERFORM public._agency_pay_refuse(NEW.personnel_id, 'Adding them to a Fairfield pay run');
  ELSIF TG_TABLE_NAME = 'personnel_expenses' THEN
    PERFORM public._agency_pay_refuse(NEW.personnel_id, CASE WHEN NEW.category ILIKE 'per%diem%' THEN 'A Fairfield per diem for them' ELSE 'A Fairfield expense or reimbursement for them' END);
  ELSIF TG_TABLE_NAME = 'reimbursements' THEN
    PERFORM public._agency_pay_refuse(NEW.personnel_id, 'A Fairfield reimbursement for them');
  ELSIF TG_TABLE_NAME = 'travel_trip_pay' THEN
    PERFORM public._agency_pay_refuse((SELECT t.personnel_id FROM public.travel_trips t WHERE t.id = NEW.trip_id), 'Travel pay for them');
  ELSIF TG_TABLE_NAME = 'vendor_bills' THEN
    FOR r IN SELECT p.id FROM public.personnel p WHERE p.linked_vendor_id = NEW.vendor_id LOOP
      PERFORM public._agency_pay_refuse(r.id, 'A bill to them as an individual');
    END LOOP;
  ELSIF TG_TABLE_NAME = 'time_entries' THEN
    IF NEW.vendor_bill_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.vendor_bill_id IS DISTINCT FROM NEW.vendor_bill_id) THEN
      PERFORM public._agency_pay_refuse(NEW.personnel_id, 'A bill made from their time entries');
    END IF;
  ELSIF TG_TABLE_NAME = 'personnel' THEN
    IF NEW.linked_vendor_id IS NOT NULL AND OLD.linked_vendor_id IS DISTINCT FROM NEW.linked_vendor_id THEN
      PERFORM public._agency_pay_refuse(NEW.id, 'An individual vendor record for bills to them');
    END IF;
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS zz_agency_pay_guard ON public.reimbursements;
CREATE TRIGGER zz_agency_pay_guard BEFORE INSERT ON public.reimbursements FOR EACH ROW EXECUTE FUNCTION public.guard_agency_pay();

COMMENT ON COLUMN public.vendors.is_staffing_agency IS 'Agency portal enabled. Not the definition of a subcontractor: see _is_subcontractor_link.';