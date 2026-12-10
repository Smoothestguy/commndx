-- Same rules, evaluated once per query (initplan) instead of once per row. Roles, commands and permissive/restrictive mode are unchanged by ALTER POLICY.
ALTER POLICY "Admins and managers can manage job postings" ON public.job_postings
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)));
ALTER POLICY "Staff can view job postings" ON public.job_postings
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'user'::public.app_role)));
ALTER POLICY "customer_ops_no_direct_access" ON public.job_postings
  USING (NOT (SELECT public.is_customer_ops((SELECT auth.uid()))))
  WITH CHECK (NOT (SELECT public.is_customer_ops((SELECT auth.uid()))));

ALTER POLICY "Admins and managers can manage task orders" ON public.project_task_orders
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)));
ALTER POLICY "Authenticated users can view task orders" ON public.project_task_orders
  USING ((SELECT auth.uid()) IS NOT NULL);
ALTER POLICY "customer_ops_no_direct_access" ON public.project_task_orders
  USING (NOT (SELECT public.is_customer_ops((SELECT auth.uid()))))
  WITH CHECK (NOT (SELECT public.is_customer_ops((SELECT auth.uid()))));