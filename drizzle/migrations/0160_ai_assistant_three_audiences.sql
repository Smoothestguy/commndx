CREATE TABLE public.ai_assistant_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  staff_enabled boolean NOT NULL DEFAULT true,
  worker_enabled boolean NOT NULL DEFAULT true,
  applicant_enabled boolean NOT NULL DEFAULT true,
  watch_enabled boolean NOT NULL DEFAULT true,
  inbox_summary_enabled boolean NOT NULL DEFAULT false,
  monthly_cap_credits numeric NOT NULL DEFAULT 200 CHECK (monthly_cap_credits >= 0),
  staff_daily_limit integer NOT NULL DEFAULT 200 CHECK (staff_daily_limit >= 0),
  worker_daily_limit integer NOT NULL DEFAULT 30 CHECK (worker_daily_limit >= 0),
  applicant_daily_limit integer NOT NULL DEFAULT 15 CHECK (applicant_daily_limit >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.ai_assistant_settings (id) VALUES (1);
GRANT SELECT, UPDATE ON public.ai_assistant_settings TO authenticated;
GRANT ALL ON public.ai_assistant_settings TO service_role;
ALTER TABLE public.ai_assistant_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read AI settings" ON public.ai_assistant_settings FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins change AI settings" ON public.ai_assistant_settings FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.ai_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL CHECK (audience IN ('staff', 'worker')),
  user_id uuid NOT NULL,
  personnel_id uuid REFERENCES public.personnel(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_chats_user_idx ON public.ai_chats (user_id, last_message_at DESC);
CREATE INDEX ai_chats_personnel_idx ON public.ai_chats (personnel_id);
GRANT SELECT ON public.ai_chats TO authenticated;
GRANT ALL ON public.ai_chats TO service_role;
ALTER TABLE public.ai_chats ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own chats and admins" ON public.ai_chats FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.ai_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id uuid NOT NULL REFERENCES public.ai_chats(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  links jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_chat_messages_chat_idx ON public.ai_chat_messages (chat_id, created_at);
GRANT SELECT ON public.ai_chat_messages TO authenticated;
GRANT ALL ON public.ai_chat_messages TO service_role;
ALTER TABLE public.ai_chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own chat messages and admins" ON public.ai_chat_messages FOR SELECT TO authenticated
  USING (chat_id IN (SELECT c.id FROM public.ai_chats c WHERE c.user_id = (SELECT auth.uid()))
         OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.ai_tool_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id uuid REFERENCES public.ai_chats(id) ON DELETE SET NULL,
  audience text NOT NULL,
  user_id uuid,
  tool text NOT NULL,
  args jsonb NOT NULL DEFAULT '{}'::jsonb,
  ok boolean NOT NULL DEFAULT true,
  row_count integer,
  ms integer,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_tool_calls_created_idx ON public.ai_tool_calls (created_at DESC);
CREATE INDEX ai_tool_calls_chat_idx ON public.ai_tool_calls (chat_id);
GRANT SELECT ON public.ai_tool_calls TO authenticated;
GRANT ALL ON public.ai_tool_calls TO service_role;
ALTER TABLE public.ai_tool_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read AI tool calls" ON public.ai_tool_calls FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.ai_usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL,
  actor_key text NOT NULL,
  actor_key2 text,
  model text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_credits numeric NOT NULL DEFAULT 0,
  rounds integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_events_created_idx ON public.ai_usage_events (created_at DESC);
CREATE INDEX ai_usage_events_actor_idx ON public.ai_usage_events (actor_key, created_at DESC);
CREATE INDEX ai_usage_events_actor2_idx ON public.ai_usage_events (actor_key2, created_at DESC);
GRANT SELECT ON public.ai_usage_events TO authenticated;
GRANT ALL ON public.ai_usage_events TO service_role;
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read AI usage" ON public.ai_usage_events FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.ai_watch_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_key text NOT NULL,
  day date NOT NULL,
  kind text NOT NULL,
  summary text NOT NULL,
  link text,
  personnel_id uuid REFERENCES public.personnel(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issue_key, day)
);
CREATE INDEX ai_watch_issues_created_idx ON public.ai_watch_issues (created_at DESC);
CREATE INDEX ai_watch_issues_personnel_idx ON public.ai_watch_issues (personnel_id);
GRANT SELECT ON public.ai_watch_issues TO authenticated;
GRANT ALL ON public.ai_watch_issues TO service_role;
ALTER TABLE public.ai_watch_issues ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff read watch issues" ON public.ai_watch_issues FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))));

-- Usage so far, for Settings (admins only).
CREATE FUNCTION public.ai_usage_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_month timestamptz := date_trunc('month', now());
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'month_credits', (SELECT COALESCE(sum(cost_credits), 0) FROM public.ai_usage_events WHERE created_at >= v_month),
    'by_audience', (SELECT COALESCE(jsonb_object_agg(audience, x), '{}'::jsonb) FROM (
        SELECT audience, jsonb_build_object('answers', count(*), 'credits', COALESCE(sum(cost_credits), 0),
               'today', count(*) FILTER (WHERE created_at >= date_trunc('day', now()))) x
          FROM public.ai_usage_events WHERE created_at >= v_month GROUP BY audience) a),
    'lookups_month', (SELECT count(*) FROM public.ai_tool_calls WHERE created_at >= v_month));
END $$;
REVOKE ALL ON FUNCTION public.ai_usage_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_usage_summary() TO authenticated, service_role;

-- What the watcher flags. p_test = true looks only at made-up "ZZ TEST" people and sites; false leaves them out.
CREATE FUNCTION public.ai_watch_scan(p_test boolean DEFAULT false)
RETURNS TABLE (issue_key text, kind text, summary text, link text, personnel_id uuid, once boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- Onboarding codes that could not be sent (last 24 hours), one line per person.
  SELECT 'code_fail:' || p.id, 'onboarding_code',
         btrim(p.first_name || ' ' || p.last_name) || ' could not get an onboarding code ' || count(*) || CASE WHEN count(*) = 1 THEN ' time' ELSE ' times' END
           || ' in the last 24 hours (' || string_agg(DISTINCT replace(f.reason, '_', ' '), ', ') || ').' || CASE WHEN count(*) >= 2 THEN ' Repeated: call them.' ELSE '' END,
         '/personnel/' || p.id, p.id, false
    FROM public.onboarding_code_failures f JOIN public.personnel p ON p.id = f.personnel_id
   WHERE f.created_at > now() - interval '24 hours' AND (p.first_name LIKE 'ZZ TEST%') = p_test
   GROUP BY p.id, p.first_name, p.last_name
  UNION ALL
  -- Opened the onboarding link more than 24 hours ago and still not finished.
  SELECT 'onb_stuck:' || p.id, 'onboarding_stuck',
         btrim(p.first_name || ' ' || p.last_name) || ' opened onboarding ' || to_char(min(t.first_opened_at) AT TIME ZONE 'America/Chicago', 'Mon FMDD') || ' and has not finished.',
         '/personnel/' || p.id, p.id, false
    FROM public.personnel_onboarding_tokens t JOIN public.personnel p ON p.id = t.personnel_id
   WHERE t.first_opened_at BETWEEN now() - interval '14 days' AND now() - interval '24 hours'
     AND t.used_at IS NULL AND t.revoked_at IS NULL AND t.expires_at > now()
     AND COALESCE(p.onboarding_status, '') <> 'completed' AND p.status = 'active' AND p.merged_into_id IS NULL AND p.employer_customer_id IS NULL
     AND (p.first_name LIKE 'ZZ TEST%') = p_test
   GROUP BY p.id, p.first_name, p.last_name
  UNION ALL
  -- First-day check-in: deadline passed without an answer.
  SELECT 'checkin_miss:' || c.id, 'no_show',
         btrim(p.first_name || ' ' || p.last_name) || ' did not check in for the first day at ' || l.name || '.',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_checkins c JOIN public.personnel p ON p.id = c.personnel_id JOIN public.project_locations l ON l.id = c.location_id
   WHERE c.deadline_at < now() AND c.start_at > now() - interval '24 hours' AND c.checked_in_at IS NULL AND c.kept_at IS NULL
     AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Left, but expects to arrive after the report time.
  SELECT 'late:' || a.id, 'late',
         btrim(p.first_name || ' ' || p.last_name) || ' is running late to ' || l.name || ' (expected ' || to_char(a.eta_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'HH24MI') || ', report time ' || to_char(a.report_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'HH24MI') || ').',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_arrivals a JOIN public.personnel p ON p.id = a.personnel_id JOIN public.project_locations l ON l.id = a.location_id
   WHERE a.departed_at IS NOT NULL AND a.arrived_at IS NULL AND a.eta_at > a.report_at AND a.report_at > now() - interval '12 hours'
     AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Should have left by now and has not.
  SELECT 'not_left:' || a.id, 'not_left',
         btrim(p.first_name || ' ' || p.last_name) || ' has not left yet for ' || l.name || ' (report time ' || to_char(a.report_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'HH24MI') || ').',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_arrivals a JOIN public.personnel p ON p.id = a.personnel_id JOIN public.project_locations l ON l.id = a.location_id
   WHERE a.leave_by_at IS NOT NULL AND a.leave_by_at + interval '15 minutes' < now() AND a.departed_at IS NULL AND a.arrived_at IS NULL
     AND a.report_at > now() - interval '2 hours' AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Report time passed 30+ minutes ago with no departure and no arrival.
  SELECT 'no_show:' || a.id, 'no_show',
         btrim(p.first_name || ' ' || p.last_name) || ' has not left or arrived at ' || l.name || ', more than 30 minutes after report time.',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.assignment_arrivals a JOIN public.personnel p ON p.id = a.personnel_id JOIN public.project_locations l ON l.id = a.location_id
   WHERE a.report_at BETWEEN now() - interval '12 hours' AND now() - interval '30 minutes' AND a.departed_at IS NULL AND a.arrived_at IS NULL
     AND (l.name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Worker texts and emails that were not delivered.
  SELECT 'wm_fail:' || m.id, 'message_failed',
         btrim(p.first_name || ' ' || p.last_name) || ': a ' || CASE m.channel WHEN 'sms' THEN 'text' ELSE COALESCE(m.channel, 'message') END || ' (' || replace(COALESCE(m.kind, 'message'), '_', ' ') || ') was not delivered.',
         '/personnel/' || p.id, p.id, true
    FROM public.worker_messages m JOIN public.personnel p ON p.id = m.personnel_id
   WHERE m.created_at > now() - interval '24 hours' AND m.status IN ('failed', 'undelivered', 'bounced') AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  SELECT 'msg_fail:' || m.id, 'message_failed',
         'A text to ' || COALESCE(NULLIF(btrim(m.recipient_name), ''), 'someone') || ' failed to send.',
         CASE WHEN m.recipient_type = 'personnel' AND m.recipient_id IS NOT NULL THEN '/personnel/' || m.recipient_id ELSE '/messages' END,
         NULL::uuid, true
    FROM public.messages m
   WHERE m.created_at > now() - interval '24 hours' AND m.status = 'failed' AND COALESCE(m.direction, 'outbound') <> 'inbound'
     AND (COALESCE(m.recipient_name, '') LIKE 'ZZ TEST%') = p_test
  UNION ALL
  SELECT 'email_bounce:' || d.id, 'message_failed',
         'The onboarding email to ' || btrim(p.first_name || ' ' || p.last_name) || ' bounced.',
         '/personnel/' || p.id, p.id, true
    FROM public.onboarding_email_deliveries d JOIN public.personnel p ON p.id = d.personnel_id
   WHERE d.final_status = 'bounced' AND COALESCE(d.checked_at, d.sent_at) > now() - interval '24 hours' AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Shifts longer than 16 hours.
  SELECT 'long_shift:' || vp.id, 'clock',
         btrim(p.first_name || ' ' || p.last_name) || ' has a shift of ' || round((extract(epoch FROM COALESCE(vp.checked_out_at, now()) - vp.checked_in_at) / 3600)::numeric, 1)
           || ' hours starting ' || to_char(vp.checked_in_at AT TIME ZONE COALESCE(l.timezone, 'America/Chicago'), 'FMMM/FMDD') || ' at ' || l.name || CASE WHEN vp.checked_out_at IS NULL THEN ' (still open).' ELSE '.' END,
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', p.id, true
    FROM public.visit_personnel vp JOIN public.location_visits v ON v.id = vp.visit_id JOIN public.project_locations l ON l.id = v.location_id JOIN public.personnel p ON p.id = vp.personnel_id
   WHERE vp.checked_in_at > now() - interval '35 days' AND COALESCE(vp.checked_out_at, now()) - vp.checked_in_at > interval '16 hours'
     AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- Two visits for the same person that overlap.
  SELECT 'overlap:' || a.id || ':' || b.id, 'clock',
         btrim(p.first_name || ' ' || p.last_name) || ' has two overlapping visits on ' || to_char(b.checked_in_at AT TIME ZONE 'America/Chicago', 'FMMM/FMDD') || '.',
         '/personnel/' || p.id, p.id, true
    FROM public.visit_personnel a JOIN public.visit_personnel b ON b.personnel_id = a.personnel_id AND b.id > a.id
         AND a.checked_in_at < COALESCE(b.checked_out_at, now()) AND b.checked_in_at < COALESCE(a.checked_out_at, now())
    JOIN public.personnel p ON p.id = a.personnel_id
   WHERE a.checked_in_at > now() - interval '35 days' AND b.checked_in_at > now() - interval '35 days' AND (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- More than 84 hours in one week.
  SELECT 'week84:' || p.id || ':' || w.wk, 'clock',
         btrim(p.first_name || ' ' || p.last_name) || ' has ' || round(w.h, 1) || ' hours in the week of ' || to_char(w.wk, 'FMMM/FMDD') || ' (over 84).',
         '/personnel/' || p.id, p.id, true
    FROM (SELECT te.personnel_id, date_trunc('week', te.entry_date)::date wk, sum(te.hours) h FROM public.time_entries te
           WHERE te.voided_at IS NULL AND te.personnel_id IS NOT NULL AND te.entry_date >= current_date - 35 GROUP BY 1, 2 HAVING sum(te.hours) > 84) w
    JOIN public.personnel p ON p.id = w.personnel_id
   WHERE (p.first_name LIKE 'ZZ TEST%') = p_test
  UNION ALL
  -- People still on the roster of a closed site.
  SELECT 'closed_roster:' || l.id, 'closed_site',
         count(*) || CASE WHEN count(*) = 1 THEN ' person is' ELSE ' people are' END || ' still on the roster of closed site ' || l.name || '.',
         '/projects/' || l.project_id || '/locations/' || l.id || '?tab=crew', NULL::uuid, false
    FROM public.location_assignments la JOIN public.project_locations l ON l.id = la.location_id
   WHERE l.status = 'closed' AND la.status IN ('active', 'pending') AND (l.name LIKE 'ZZ TEST%') = p_test
   GROUP BY l.id, l.name, l.project_id
$$;
REVOKE ALL ON FUNCTION public.ai_watch_scan(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_watch_scan(boolean) TO service_role;