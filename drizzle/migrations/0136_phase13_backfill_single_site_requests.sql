UPDATE public.project_task_orders t
SET location_id = (SELECT l.id FROM public.project_locations l WHERE l.project_id = t.project_id AND l.status = 'active')
WHERE t.location_id IS NULL
  AND (SELECT count(*) FROM public.project_locations l WHERE l.project_id = t.project_id AND l.status = 'active') = 1
  AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = t.project_id AND p.deleted_at IS NULL AND p.archived_at IS NULL
              AND p.status::text <> 'completed' AND p.stage::text NOT IN ('complete','canceled'));

DO $do$
DECLARE r record; v jsonb;
BEGIN
  FOR r IN SELECT id FROM public.project_task_orders WHERE location_id IS NOT NULL LOOP
    v := public._request_roster_backfill(r.id, NULL, false);
    INSERT INTO public.audit_logs (user_email, action_type, resource_type, resource_id, changes_before, changes_after, metadata, success)
    VALUES ('system:phase13-backfill', 'request_roster_backfill', 'project_task_order', r.id, '{}'::jsonb, v, jsonb_build_object('at', now(), 'one_time', true), true);
  END LOOP;
END $do$;