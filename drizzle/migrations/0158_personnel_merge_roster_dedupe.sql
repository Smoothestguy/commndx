CREATE OR REPLACE FUNCTION public.personnel_merge(p_primary uuid, p_secondary uuid, p_reason text, p_first_name text DEFAULT NULL, p_last_name text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; v_ended jsonb; v_actor uuid := COALESCE(auth.uid(), p_actor);
BEGIN
  IF NOT public._personnel_merge_may(true) THEN RAISE EXCEPTION 'Only an admin can merge people' USING ERRCODE = '42501'; END IF;
  v := public.personnel_merge_execute(p_primary, p_secondary, p_reason, p_first_name, p_last_name, v_actor);
  -- Roster entries the archived record still holds are duplicates of the kept record's: end them (never delete), remembering how they were.
  SELECT jsonb_build_object(
    'location_assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'status', status, 'unassigned_at', unassigned_at)) FROM public.location_assignments WHERE personnel_id = p_secondary AND status IN ('active', 'pending')), '[]'::jsonb),
    'personnel_project_assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'status', status, 'active', active, 'unassigned_at', unassigned_at, 'unassigned_by', unassigned_by, 'unassigned_reason', unassigned_reason)) FROM public.personnel_project_assignments WHERE personnel_id = p_secondary AND status = 'active'), '[]'::jsonb))
    INTO v_ended;
  UPDATE public.location_assignments SET status = 'unassigned', unassigned_at = now() WHERE personnel_id = p_secondary AND status IN ('active', 'pending');
  UPDATE public.personnel_project_assignments SET status = 'unassigned', active = false, unassigned_at = now(), unassigned_by = v_actor, unassigned_reason = 'Duplicate record merged'
   WHERE personnel_id = p_secondary AND status = 'active';
  UPDATE public.personnel_merges SET snapshot = snapshot || jsonb_build_object('ended_duplicates', v_ended) WHERE id = (v ->> 'merge_id')::uuid;
  RETURN v || jsonb_build_object('ended_duplicates', v_ended);
END $$;
REVOKE ALL ON FUNCTION public.personnel_merge(uuid, uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_merge(uuid, uuid, text, text, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.personnel_merge_revert(p_merge_id uuid, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.personnel_merges; x jsonb;
BEGIN
  IF NOT public._personnel_merge_may(true) THEN RAISE EXCEPTION 'Only an admin can undo a merge' USING ERRCODE = '42501'; END IF;
  SELECT * INTO m FROM public.personnel_merges WHERE id = p_merge_id FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Merge not found'; END IF;
  IF m.undone_at IS NOT NULL THEN RAISE EXCEPTION 'This merge was already undone'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(m.snapshot -> 'ended_duplicates' -> 'location_assignments', '[]'::jsonb)) LOOP
    UPDATE public.location_assignments SET status = x ->> 'status', unassigned_at = NULLIF(x ->> 'unassigned_at', '')::timestamptz WHERE id = (x ->> 'id')::uuid AND personnel_id = m.secondary_id;
  END LOOP;
  FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(m.snapshot -> 'ended_duplicates' -> 'personnel_project_assignments', '[]'::jsonb)) LOOP
    UPDATE public.personnel_project_assignments SET status = x ->> 'status', active = COALESCE((x ->> 'active')::boolean, true), unassigned_at = NULLIF(x ->> 'unassigned_at', '')::timestamptz,
           unassigned_by = NULLIF(x ->> 'unassigned_by', '')::uuid, unassigned_reason = x ->> 'unassigned_reason'
     WHERE id = (x ->> 'id')::uuid AND personnel_id = m.secondary_id;
  END LOOP;
  RETURN public.personnel_merge_undo(p_merge_id, COALESCE(auth.uid(), p_actor));
END $$;
REVOKE ALL ON FUNCTION public.personnel_merge_revert(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_merge_revert(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.personnel_merge_execute(uuid, uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.personnel_merge_undo(uuid, uuid) FROM PUBLIC, anon, authenticated;