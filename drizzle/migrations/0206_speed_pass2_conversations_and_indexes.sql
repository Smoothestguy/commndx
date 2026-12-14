CREATE OR REPLACE FUNCTION public.conversation_list_for_user(p_all boolean DEFAULT false)
RETURNS TABLE (
  id uuid, participant_1_type text, participant_1_id uuid, participant_2_type text, participant_2_id uuid,
  last_message_at timestamptz, last_message_preview text, created_at timestamptz, updated_at timestamptz,
  other_type text, other_id uuid, other_name text, other_photo text, unread_count integer,
  owner_id uuid, owner_name text, is_owned_by_me boolean
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $fn$
  WITH me AS (SELECT auth.uid() AS uid),
  base AS (
    SELECT c.*, cp.unread_count AS my_unread,
           (c.participant_1_type = 'user' AND c.participant_1_id = me.uid) AS is_p1,
           (c.participant_2_type = 'user' AND c.participant_2_id = me.uid) AS is_p2
    FROM public.conversations c
    CROSS JOIN me
    LEFT JOIN public.conversation_participants cp
      ON cp.conversation_id = c.id AND cp.participant_type = 'user' AND cp.participant_id = me.uid
    WHERE me.uid IS NOT NULL AND (p_all OR cp.id IS NOT NULL)
  ),
  sided AS (
    SELECT b.*,
      CASE WHEN p_all THEN (CASE WHEN b.participant_1_type <> 'user' THEN 1 ELSE 2 END)
           WHEN b.is_p1 THEN 2
           WHEN b.is_p2 THEN 1
           WHEN b.participant_1_type <> 'user' THEN 1
           WHEN b.participant_2_type <> 'user' THEN 2
           ELSE 1 END AS side
    FROM base b
  ),
  r AS (
    SELECT s.*,
      CASE s.side WHEN 1 THEN s.participant_1_type ELSE s.participant_2_type END AS ot,
      CASE s.side WHEN 1 THEN s.participant_1_id ELSE s.participant_2_id END AS oid
    FROM sided s
  )
  SELECT r.id, r.participant_1_type, r.participant_1_id, r.participant_2_type, r.participant_2_id,
         r.last_message_at, r.last_message_preview, r.created_at, r.updated_at,
         r.ot, r.oid,
         CASE r.ot
           WHEN 'user' THEN (SELECT btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) FROM public.profiles p WHERE p.id = r.oid)
           WHEN 'personnel' THEN (SELECT btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) FROM public.personnel p WHERE p.id = r.oid)
           WHEN 'customer' THEN (SELECT coalesce(c.name, '') FROM public.customers c WHERE c.id = r.oid)
           WHEN 'applicant' THEN (SELECT btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')) FROM public.applicants a WHERE a.id = r.oid)
         END,
         CASE r.ot
           WHEN 'personnel' THEN (SELECT p.photo_url FROM public.personnel p WHERE p.id = r.oid)
           WHEN 'applicant' THEN (SELECT a.photo_url FROM public.applicants a WHERE a.id = r.oid)
         END,
         CASE WHEN p_all THEN 0 ELSE coalesce(r.my_unread, 0) END,
         r.participant_1_id,
         CASE WHEN NOT p_all THEN NULL ELSE
           CASE r.participant_1_type
             WHEN 'user' THEN (SELECT btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) FROM public.profiles p WHERE p.id = r.participant_1_id)
             WHEN 'personnel' THEN (SELECT btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) FROM public.personnel p WHERE p.id = r.participant_1_id)
             WHEN 'customer' THEN (SELECT coalesce(c.name, '') FROM public.customers c WHERE c.id = r.participant_1_id)
             WHEN 'applicant' THEN (SELECT btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')) FROM public.applicants a WHERE a.id = r.participant_1_id)
           END
         END,
         r.is_p1
  FROM r
  ORDER BY r.last_message_at DESC NULLS LAST;
$fn$;

REVOKE ALL ON FUNCTION public.conversation_list_for_user(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conversation_list_for_user(boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.conversation_messages_page(
  p_conversation_id uuid, p_limit integer DEFAULT 50, p_before timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid, conversation_id uuid, sender_type text, sender_id uuid, content text, message_type text,
  read_at timestamptz, delivered_at timestamptz, created_at timestamptz, status text, error_message text,
  error_code text, retry_count integer, failed_at timestamptz, metadata jsonb, sender_name text
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $fn$
  SELECT m.id, m.conversation_id, m.sender_type, m.sender_id, m.content, m.message_type,
         m.read_at, m.delivered_at, m.created_at, m.status, m.error_message,
         m.error_code, m.retry_count, m.failed_at, m.metadata,
         coalesce(CASE m.sender_type
           WHEN 'user' THEN (SELECT coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), 'Unknown User') FROM public.profiles p WHERE p.id = m.sender_id)
           WHEN 'personnel' THEN (SELECT btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) FROM public.personnel p WHERE p.id = m.sender_id)
           WHEN 'customer' THEN (SELECT c.name FROM public.customers c WHERE c.id = m.sender_id)
           WHEN 'applicant' THEN (SELECT btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')) FROM public.applicants a WHERE a.id = m.sender_id)
         END, 'Unknown')
  FROM public.conversation_messages m
  WHERE m.conversation_id = p_conversation_id
    AND (p_before IS NULL OR (m.created_at, m.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  ORDER BY m.created_at DESC, m.id DESC
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 200);
$fn$;

REVOKE ALL ON FUNCTION public.conversation_messages_page(uuid, integer, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conversation_messages_page(uuid, integer, timestamptz, uuid) TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS idx_conv_messages_conv_created ON public.conversation_messages (conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_applications_submitted_by_user ON public.applications (submitted_by_user_id);
CREATE INDEX IF NOT EXISTS idx_applicants_vendor ON public.applicants (vendor_id);
CREATE INDEX IF NOT EXISTS idx_personnel_employer_customer ON public.personnel (employer_customer_id);
CREATE INDEX IF NOT EXISTS idx_personnel_linked_vendor ON public.personnel (linked_vendor_id);
CREATE INDEX IF NOT EXISTS idx_invoice_line_items_jo_line ON public.invoice_line_items (jo_line_item_id);
CREATE INDEX IF NOT EXISTS idx_invoice_line_items_product ON public.invoice_line_items (product_id);
CREATE INDEX IF NOT EXISTS idx_invoices_estimate ON public.invoices (estimate_id);
CREATE INDEX IF NOT EXISTS idx_worker_messages_location ON public.worker_messages (location_id);
CREATE INDEX IF NOT EXISTS idx_ppa_rate_bracket ON public.personnel_project_assignments (rate_bracket_id);
CREATE INDEX IF NOT EXISTS idx_site_checkin_tokens_location ON public.site_checkin_tokens (location_id);
CREATE INDEX IF NOT EXISTS idx_emergency_contacts_personnel ON public.emergency_contacts (personnel_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_email_deliveries_personnel ON public.onboarding_email_deliveries (personnel_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_email_deliveries_token ON public.onboarding_email_deliveries (token_id);
CREATE INDEX IF NOT EXISTS idx_personnel_schedules_project ON public.personnel_schedules (project_id);
CREATE INDEX IF NOT EXISTS idx_project_vendors_vendor ON public.project_vendors (vendor_id);
CREATE INDEX IF NOT EXISTS idx_projects_customer ON public.projects (customer_id);
CREATE INDEX IF NOT EXISTS idx_applicant_messages_job_posting ON public.applicant_messages (job_posting_id);