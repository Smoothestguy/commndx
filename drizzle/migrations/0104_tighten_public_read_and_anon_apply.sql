ALTER TABLE public.tmp_sig_xfer ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tmp_sig_xfer FROM anon, authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('badge_template_fields','Authenticated users can view badge fields'),
    ('change_order_vendor_bills','Authenticated users can view change order vendor bills'),
    ('expense_categories','Authenticated users can view expense categories'),
    ('personnel_capabilities','Authenticated users can view capabilities'),
    ('personnel_certifications','Authenticated users can view certifications'),
    ('personnel_languages','Authenticated users can view languages'),
    ('po_addendum_attachments','Authenticated users can view addendum attachments'),
    ('po_addendum_line_items','Authenticated users can view po addendum line items'),
    ('product_categories','Authenticated users can view categories'),
    ('product_units','Authenticated users can view units'),
    ('quickbooks_account_mappings','Authenticated users can view account mappings'),
    ('quickbooks_bill_mappings','Authenticated users can view bill mappings'),
    ('quickbooks_customer_mappings','Authenticated users can view customer mappings'),
    ('quickbooks_invoice_mappings','Authenticated users can view invoice mappings'),
    ('quickbooks_product_mappings','Authenticated users can view product mappings'),
    ('quickbooks_vendor_mappings','Authenticated users can view vendor mappings'),
    ('roof_warranties','Authenticated users can view roof warranties'),
    ('time_week_closeouts','Authenticated users can view week closeouts'),
    ('weekly_labor_invoice_sources','Authenticated users can view invoice sources')
  ) v(t,p) LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.p, r.t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)', r.p, r.t);
  END LOOP;
END $$;

-- Pay allocations: admin/manager only (existing "Admins and managers can manage..." ALL policy already grants their SELECT)
DROP POLICY IF EXISTS "Authenticated users can view personnel payment allocations" ON public.personnel_payment_allocations;

REVOKE DELETE, TRUNCATE, UPDATE, TRIGGER, REFERENCES ON
  public.applicants, public.applications, public.applicant_certifications, public.application_revisions,
  public.vendor_onboarding_documents, public.personnel_registrations, public.contractor_submissions
FROM anon;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') LOOP
    EXECUTE format('REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.%I FROM anon', r.relname);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.is_recent_public_application(_application_id uuid, _applicant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.id = _application_id
      AND a.created_at > now() - interval '24 hours'
      AND (_applicant_id IS NULL OR a.applicant_id = _applicant_id)
  )
$$;
REVOKE ALL ON FUNCTION public.is_recent_public_application(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_recent_public_application(uuid, uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Public can insert certifications" ON public.applicant_certifications;
CREATE POLICY "Public can insert certifications" ON public.applicant_certifications
  FOR INSERT TO anon, authenticated
  WITH CHECK (public.is_recent_public_application(application_id, applicant_id));

DROP POLICY IF EXISTS "Public can insert revisions" ON public.application_revisions;
CREATE POLICY "Public can insert revisions" ON public.application_revisions
  FOR INSERT TO anon, authenticated
  WITH CHECK (public.is_recent_public_application(application_id, NULL));