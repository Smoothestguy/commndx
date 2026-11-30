CREATE TABLE public.applicant_device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id uuid NOT NULL REFERENCES public.applicants(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '180 days',
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX applicant_device_tokens_applicant_idx ON public.applicant_device_tokens(applicant_id);
REVOKE ALL ON public.applicant_device_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.applicant_device_tokens TO service_role;
ALTER TABLE public.applicant_device_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages device tokens" ON public.applicant_device_tokens FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE public.apply_link_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  phone text NOT NULL,
  job_posting_id uuid NOT NULL REFERENCES public.job_postings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '72 hours',
  used_at timestamptz
);
CREATE INDEX apply_link_tokens_posting_idx ON public.apply_link_tokens(job_posting_id);
CREATE INDEX apply_link_tokens_phone_idx ON public.apply_link_tokens(phone, created_at DESC);
REVOKE ALL ON public.apply_link_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.apply_link_tokens TO service_role;
ALTER TABLE public.apply_link_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages apply link tokens" ON public.apply_link_tokens FOR ALL TO service_role USING (true) WITH CHECK (true);