-- The view called is_customer_ops(), which anonymous visitors may not execute, so every public read failed
-- with "permission denied" and the apply form silently lost its position picker. The same rule is now
-- written inline (tables in a view are read with the view owner's rights), so no function grant is needed.
CREATE OR REPLACE VIEW public.public_task_order_positions AS
 SELECT top.id,
    top.task_order_id,
    top.position_label,
    top.headcount,
        CASE
            WHEN top.show_pay_publicly THEN top.advertised_pay_rate
            ELSE NULL::numeric
        END AS advertised_pay_rate
   FROM public.task_order_positions top
  WHERE top.task_order_id IN (SELECT jp.task_order_id FROM public.job_postings jp WHERE jp.is_open = true)
    AND NOT (
      (SELECT auth.uid()) IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.role = 'customer_ops')
      AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.role IN ('admin', 'manager'))
    );

-- Read-only: the view runs with its owner's rights, so write grants on it would let a visitor change
-- positions of open postings without passing the table's access rules.
REVOKE ALL ON public.public_task_order_positions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_task_order_positions TO anon, authenticated;
GRANT ALL ON public.public_task_order_positions TO service_role;