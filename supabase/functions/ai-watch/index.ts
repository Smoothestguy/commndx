// Watch and alert: every 30 minutes this looks for problems and puts notices in the STAFF bell only. It never
// messages a worker or an applicant and never changes a record. One notice per issue per day (issues about past
// data are noticed once). A digest goes to the bell at 7 AM Central. No model is called: the rules are in
// `ai_watch_scan` and the summaries are plain sentences built from the records.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { requireCaller, ADMIN_ROLES } from '../_shared/requireCaller.ts';
import { RETENTION_DAYS } from '../_shared/aiAssistant.ts';
import { digestDue, digestText, ONCE_DAY, type Issue } from '../_shared/aiWatch.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const Body = z.object({ dry: z.boolean().optional(), test: z.boolean().optional(), now: z.string().datetime().optional() }).strict();
const MAX_NOTICES = 25, BURST = 5;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  // The schedule, another server function, or an admin (an admin run is always a preview that writes nothing).
  const caller = await requireCaller(req, ADMIN_ROLES);
  if (caller instanceof Response) return caller;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const dry = parsed.data.dry === true || !caller.service, test = parsed.data.test === true;
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const set = await db.from('ai_assistant_settings').select('watch_enabled, inbox_summary_enabled').eq('id', 1).single();
    if (set.error) throw set.error;
    if (!set.data.watch_enabled && !dry) return json({ skipped: 'watcher is off' });
    const scan = await db.rpc('ai_watch_scan', { p_test: test });
    if (scan.error) throw scan.error;
    const found = (scan.data ?? []) as Issue[];
    const now = parsed.data.now && dry ? new Date(parsed.data.now) : new Date();
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);
    if (dry) return json({ dry: true, test, found: found.length, issues: found.map((i) => ({ kind: i.kind, summary: i.summary, link: i.link, once: i.once })), digest_due: digestDue(now, null), digest: digestText(found.map((i) => i.kind)) });

    // Reserve each issue first (unique per issue per day); only newly reserved ones are noticed.
    const fresh: Issue[] = [];
    for (const i of found) {
      const ins = await db.from('ai_watch_issues').insert({ issue_key: i.issue_key, day: i.once ? ONCE_DAY : day, kind: i.kind, summary: i.summary, link: i.link, personnel_id: i.personnel_id }).select('id');
      if (!ins.error && ins.data?.length) fresh.push(i); else if (ins.error && ins.error.code !== '23505') console.error('[ai-watch] reserve failed', ins.error.code);
    }
    const staff = await db.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
    const users = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))];
    const title: Record<string, string> = { onboarding_code: 'Onboarding problems', onboarding_stuck: 'Onboarding problems', no_show: 'No-show', late: 'Running late', not_left: 'Not left yet', message_failed: 'Message not delivered', clock: 'Time record check', closed_site: 'Closed site roster' };
    // A burst of the same kind (a backlog of old time records, a bad send run) becomes one notice, not dozens.
    const byKind = new Map<string, Issue[]>();
    for (const i of fresh) byKind.set(i.kind, [...(byKind.get(i.kind) ?? []), i]);
    const single = [...byKind.values()].filter((l) => l.length <= BURST).flat().slice(0, MAX_NOTICES);
    const bursts = [...byKind.entries()].filter(([, l]) => l.length > BURST);
    const row = (user_id: string, t: string, message: string, priority: string, link: string, related: string | null, key: string) => ({ user_id, title: t, message, notification_type: 'ai_watch', is_read: false, priority, link_url: link, related_id: related, group_key: key });
    const notices = test ? [] : [
      ...single.flatMap((i) => users.map((u) => row(u, title[i.kind] ?? 'Watch', i.summary, i.kind === 'no_show' || i.kind === 'onboarding_code' ? 'high' : 'normal', i.link || '/admin/notifications', i.personnel_id, `ai_watch_${i.issue_key}_${day}`))),
      ...bursts.flatMap(([kind, l]) => users.map((u) => row(u, title[kind] ?? 'Watch', `${l.length} new items: ${l.slice(0, 2).map((i) => i.summary).join(' ')} And ${l.length - 2} more in Settings, AI assistant, Watch.`, 'normal', '/settings#ai-assistant', null, `ai_watch_burst_${kind}_${day}`))),
    ];
    if (notices.length) { const n = await db.from('admin_notifications').insert(notices); if (n.error) console.error('[ai-watch] notices failed', n.error.code); }

    // Daily digest at 7 AM Central: what was flagged since yesterday's digest.
    let digest = false;
    const last = await db.from('ai_watch_issues').select('created_at').eq('kind', 'digest').order('created_at', { ascending: false }).limit(1);
    if (!test && digestDue(now, last.data?.[0]?.created_at ?? null)) {
      const res = await db.from('ai_watch_issues').insert({ issue_key: 'digest', day, kind: 'digest', summary: '', link: '/settings#ai-assistant' }).select('id');
      if (!res.error && res.data?.length) {
        const sinceIso = new Date(now.getTime() - 86400_000).toISOString();
        const recent = await db.from('ai_watch_issues').select('kind').neq('kind', 'digest').gte('created_at', sinceIso).limit(2000);
        const textOut = digestText((recent.data ?? []).map((r: { kind: string }) => r.kind));
        await db.from('ai_watch_issues').update({ summary: textOut }).eq('id', res.data[0].id);
        const n = await db.from('admin_notifications').insert(users.map((user_id) => ({ user_id, title: 'Daily watch digest', message: textOut, notification_type: 'ai_watch_digest', is_read: false, priority: 'normal', link_url: '/settings#ai-assistant', group_key: `ai_watch_digest_${day}` })));
        if (n.error) console.error('[ai-watch] digest failed', n.error.code); else digest = true;
      }
    }
    // Chats, lookups and usage are kept 90 days.
    const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86400_000).toISOString();
    await db.from('ai_chats').delete().lt('last_message_at', cutoff);
    await db.from('ai_tool_calls').delete().lt('created_at', cutoff);
    await db.from('ai_watch_issues').delete().lt('created_at', cutoff).neq('day', ONCE_DAY);
    // Inbox summary (admin@ mail forwarded to the reply inbox) stays off until inbound email is verified.
    return json({ found: found.length, new: fresh.length, notices: notices.length, digest, inbox_summary: set.data.inbox_summary_enabled ? 'waiting for inbound email' : 'off' });
  } catch (e) {
    console.error('[ai-watch] failed', (e as Error).message);
    return json({ error: 'Watch failed' }, 500);
  }
});
