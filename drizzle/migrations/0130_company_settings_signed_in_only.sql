DROP POLICY IF EXISTS "Anyone can view company settings" ON public.company_settings;
CREATE POLICY "Signed-in accounts can view company settings" ON public.company_settings FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);