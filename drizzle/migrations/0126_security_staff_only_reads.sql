CREATE OR REPLACE FUNCTION public.is_office_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles
                  WHERE user_id = _user_id AND role IN ('admin'::public.app_role, 'manager'::public.app_role, 'accounting'::public.app_role, 'user'::public.app_role))
$$;
REVOKE ALL ON FUNCTION public.is_office_staff(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_office_staff(uuid) TO authenticated, service_role;

-- Replace every "everyone signed in" rule on these tables with an office-staff read rule.
DO $$
DECLARE t text; p record;
BEGIN
  FOREACH t IN ARRAY ARRAY['quickbooks_product_mappings','invoice_attachments','quickbooks_vendor_mappings','po_addendum_attachments','po_addendum_line_items',
    'quickbooks_customer_mappings','quickbooks_sync_logs','roof_warranties','quickbooks_invoice_mappings','time_week_closeouts','weekly_labor_invoice_sources',
    'change_order_vendor_bills','quickbooks_account_mappings','personnel_capabilities','project_documents','quickbooks_bill_mappings','personnel_certifications',
    'application_notes','personnel_languages','vendor_bill_attachments']
  LOOP
    FOR p IN SELECT policyname FROM pg_policies
              WHERE schemaname = 'public' AND tablename = t AND permissive = 'PERMISSIVE'
                AND btrim(COALESCE(qual, '')) = 'true' AND cmd IN ('SELECT', 'ALL')
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('DROP POLICY IF EXISTS "Office staff can view" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Office staff can view" ON public.%I FOR SELECT TO authenticated USING ((SELECT public.is_office_staff((SELECT auth.uid()))))', t);
  END LOOP;
END $$;

-- Workers keep their own skills, certifications and languages.
CREATE POLICY "Personnel can view own capabilities" ON public.personnel_capabilities FOR SELECT TO authenticated
  USING (personnel_id IN (SELECT p.id FROM public.personnel p WHERE p.user_id = (SELECT auth.uid())));
CREATE POLICY "Personnel can view own certifications" ON public.personnel_certifications FOR SELECT TO authenticated
  USING (personnel_id IN (SELECT p.id FROM public.personnel p WHERE p.user_id = (SELECT auth.uid())));
CREATE POLICY "Personnel can view own languages" ON public.personnel_languages FOR SELECT TO authenticated
  USING (personnel_id IN (SELECT p.id FROM public.personnel p WHERE p.user_id = (SELECT auth.uid())));
-- Workers can still tell whether a week is closed (no money in this table).
CREATE POLICY "Personnel can view week closeouts" ON public.time_week_closeouts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.personnel p WHERE p.user_id = (SELECT auth.uid())));
-- Vendors keep the attachments of their own bills.
CREATE POLICY "Vendors can view own bill attachments" ON public.vendor_bill_attachments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.vendor_bills b JOIN public.vendors v ON v.id = b.vendor_id
                  WHERE b.id = vendor_bill_attachments.bill_id AND v.user_id = (SELECT auth.uid())));

-- Files
DROP POLICY IF EXISTS "Authenticated users can view document attachments" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload document attachments" ON storage.objects;
DROP POLICY IF EXISTS "Users can view reimbursement receipts" ON storage.objects;
DROP POLICY IF EXISTS "Personnel can upload reimbursement receipts" ON storage.objects;
CREATE POLICY "Office staff can view document attachments" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'document-attachments' AND (SELECT public.is_office_staff((SELECT auth.uid()))));
CREATE POLICY "Office staff can upload document attachments" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'document-attachments' AND (SELECT public.is_office_staff((SELECT auth.uid()))));
CREATE POLICY "Personnel can view own reimbursement receipts" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'document-attachments' AND (storage.foldername(name))[1] = 'reimbursement-receipts'
         AND (storage.foldername(name))[2] IN (SELECT p.id::text FROM public.personnel p WHERE p.user_id = (SELECT auth.uid())));
CREATE POLICY "Personnel can upload own reimbursement receipts" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'document-attachments' AND (storage.foldername(name))[1] = 'reimbursement-receipts'
         AND (storage.foldername(name))[2] IN (SELECT p.id::text FROM public.personnel p WHERE p.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Authenticated users can view project documents" ON storage.objects;
CREATE POLICY "Office staff can view project documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'project-documents' AND (SELECT public.is_office_staff((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Authenticated users can read vendor documents" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload vendor documents" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete vendor documents" ON storage.objects;
CREATE POLICY "Office staff can read vendor documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'vendor-documents' AND (SELECT public.is_office_staff((SELECT auth.uid()))));
CREATE POLICY "Office staff can upload vendor documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'vendor-documents' AND (SELECT public.is_office_staff((SELECT auth.uid()))));
CREATE POLICY "Managers can delete vendor documents" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'vendor-documents' AND ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'accounting'::public.app_role))));

-- Join requests: approving creates people and assignments, so it is a manager decision.
DO $$
DECLARE def text; fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY['approve_join_request', 'deny_join_request'] LOOP
    SELECT pg_get_functiondef(p.oid) INTO def FROM pg_proc p WHERE p.proname = fn AND p.pronamespace = 'public'::regnamespace;
    IF def IS NOT NULL AND position(' OR has_role(auth.uid(),''user''::app_role)' IN def) > 0 THEN
      EXECUTE replace(def, ' OR has_role(auth.uid(),''user''::app_role)', '');
    END IF;
  END LOOP;
END $$;