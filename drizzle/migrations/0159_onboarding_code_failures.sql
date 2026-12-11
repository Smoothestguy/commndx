CREATE TABLE public.onboarding_code_failures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  personnel_id uuid REFERENCES public.personnel(id) ON DELETE CASCADE,
  step integer,
  contact_type text,
  reason text NOT NULL,
  detail text,
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX onboarding_code_failures_person_idx ON public.onboarding_code_failures (personnel_id, created_at DESC);
GRANT SELECT ON public.onboarding_code_failures TO authenticated;
GRANT ALL ON public.onboarding_code_failures TO service_role;
ALTER TABLE public.onboarding_code_failures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff read onboarding code failures" ON public.onboarding_code_failures
  FOR SELECT TO authenticated USING ((SELECT public.is_office_staff((SELECT auth.uid()))));