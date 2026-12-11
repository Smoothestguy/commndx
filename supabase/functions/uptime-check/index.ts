// Uptime check for the site and the database.
// GET  (no sign-in): a health answer for an outside monitor: 200 {"ok":true} or 503. It reads nothing private and changes nothing.
// POST (scheduled job or an admin): runs the check, remembers the result, and after 2 misses in a row texts the
//       alert number from Settings -> Application Watchdog and posts to the bell: one alert per outage, one "back up".
// A scheduled job lives inside the database, so it cannot report a full database outage while it is happening;
// the outside monitor on the GET address covers that case.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { requireCaller, ADMIN_ROLES } from '../_shared/requireCaller.ts';
import { sendText, toE164 } from '../_shared/twilioSend.ts';
import { INITIAL, needsSave, nextUptime, uptimeMessage, type UptimeState } from '../_shared/uptimeRules.ts';

const STATE_KEY = 'uptime_state';
// The address visitors use. Deliberately not SITE_URL: that setting only shapes links in messages.
const SITE = (Deno.env.get('UPTIME_SITE_URL') || 'https://fairfieldrg.com').replace(/\/$/, '');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const withTimeout = <T>(p: PromiseLike<T>, ms: number): Promise<T> =>
  Promise.race([Promise.resolve(p), new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

function db() {
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Cloud configuration missing');
  return createClient(url, key);
}

async function checkDatabase(client: ReturnType<typeof db>): Promise<{ ok: boolean; ms: number; phone: string | null }> {
  const started = Date.now();
  try {
    const { data, error } = await withTimeout(client.from('watchdog_settings').select('alert_phone').limit(1), 6000);
    return { ok: !error, ms: Date.now() - started, phone: error ? null : (data?.[0]?.alert_phone ?? null) };
  } catch {
    return { ok: false, ms: Date.now() - started, phone: null };
  }
}

async function checkSite(): Promise<{ ok: boolean; status: number | null; note: string }> {
  try {
    const res = await withTimeout(fetch(`${SITE}/?uptime=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'CommandX-Uptime/1.0', Accept: 'text/html' } }), 8000);
    const body = await res.text();
    const ok = res.ok && body.includes('id="root"');
    return { ok, status: res.status, note: ok ? 'ok' : res.ok ? 'page content missing' : `HTTP ${res.status}` };
  } catch (e) {
    console.error('[uptime] site check failed', String(e));
    return { ok: false, status: null, note: e instanceof Error && e.message === 'timeout' ? 'no answer in 8 seconds' : `could not connect: ${String(e).slice(0, 120)}` };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    if (req.method === 'GET') {
      const d = await checkDatabase(db());
      return json({ ok: d.ok, database_ms: d.ms }, d.ok ? 200 : 503);
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    const caller = await requireCaller(req, ADMIN_ROLES);
    if (caller instanceof Response) return caller;
    const parsed = z.object({ dry_run: z.boolean().optional(), simulate: z.enum(['down', 'up']).optional() }).strict().safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    // A person may only preview; only the scheduled job changes the remembered state or sends anything.
    const dry = parsed.data.dry_run === true || !caller.service;
    if (parsed.data.simulate && !dry) return json({ error: 'Simulation needs dry_run' }, 400);

    const client = db();
    // One single-row read is both the database check and the remembered state; the alert phone is read only when a message goes out.
    const dbStarted = Date.now();
    const [stateRead, site] = await Promise.all([
      withTimeout(client.from('integration_settings').select('setting_value').eq('setting_key', STATE_KEY).maybeSingle(), 6000).catch(() => ({ data: null, error: new Error('timeout') })),
      checkSite(),
    ]);
    const database = { ok: !stateRead.error, ms: Date.now() - dbStarted };
    const siteOk = site.ok;
    if (!database.ok) return json({ ok: false, database: false, site: siteOk, note: 'Database unreachable: nothing can be remembered or sent from here.' }, 503);

    const ok = parsed.data.simulate ? parsed.data.simulate === 'up' : siteOk;
    const detail = ok ? '' : `the site did not answer (${parsed.data.simulate ? 'simulated' : site.note})`;
    const prev = ((stateRead.data as { setting_value?: UptimeState } | null)?.setting_value) ?? INITIAL;
    const now = new Date().toISOString();
    const { state, actions } = nextUptime(prev, ok, detail, now);
    const messages = actions.map(uptimeMessage).filter((m): m is { title: string; text: string } => !!m);
    if (dry) return json({ ok, site: siteOk, site_note: site.note, database: true, database_ms: database.ms, dry_run: true, would_send: messages, alert_phone_set: !!toE164((await checkDatabase(client)).phone), would_save: needsSave(prev, state, actions.length, now), state });

    // A steady "up" is written only as a heartbeat, not on every run.
    const saved = needsSave(prev, state, actions.length, now);
    if (saved) {
      const { error: saveError } = await client.from('integration_settings').upsert({ setting_key: STATE_KEY, setting_value: state, updated_at: now }, { onConflict: 'setting_key' });
      if (saveError) throw saveError;
    }

    let texted = 0, posted = 0;
    if (messages.length) {
      const { data: admins } = await client.from('user_roles').select('user_id').eq('role', 'admin');
      const ids = [...new Set((admins ?? []).map((a: { user_id: string }) => a.user_id))];
      const to = toE164((await checkDatabase(client)).phone);
      for (const m of messages) {
        if (ids.length) {
          const { error } = await client.from('admin_notifications').insert(ids.map((user_id) => ({
            user_id, title: m.title, message: m.text, notification_type: 'uptime_alert', link_url: '/settings?tab=watchdog', priority: 'critical',
          })));
          if (!error) posted += ids.length;
        }
        if (to) { const sent = await sendText(to, m.text); if (sent.ok) texted += 1; else console.error('[uptime] text failed', sent.error); }
      }
    }
    return json({ ok, site: siteOk, database: true, actions: actions.map((a) => a.kind), texted, posted, saved });
  } catch (e) {
    console.error('[uptime-check]', e);
    return json({ ok: false, error: 'Check failed' }, 500);
  }
});
