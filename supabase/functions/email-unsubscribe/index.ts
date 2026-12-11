// Public: the unsubscribe link in job-opening emails. No sign-in; the signed link is the proof.
// GET  -> whether this address is unsubscribed (masked address only).
// POST -> unsubscribe (mail apps' one-click post, or the page button) or, with action "resubscribe", undo it.
// Only job-opening emails are affected; emails about someone's own application, onboarding and shifts continue.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { maskEmail, verifyUnsubscribe } from '../_shared/unsubscribe.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const q = new URL(req.url).searchParams;
    let e = q.get('e'), t = q.get('t'), action = 'unsubscribe';
    if (req.method === 'POST') {
      const type = req.headers.get('content-type') ?? '';
      if (type.includes('application/json')) {
        const b = await req.json().catch(() => ({}));
        if (typeof b?.e === 'string') e = b.e;
        if (typeof b?.t === 'string') t = b.t;
        if (b?.action === 'resubscribe') action = 'resubscribe';
      }
    }
    const email = await verifyUnsubscribe(e, t);
    if (!email) return json({ error: 'This link is not valid.' }, 400);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    if (req.method === 'GET') {
      const { data, error } = await db.rpc('email_opted_out', { p_email: email });
      if (error) throw new Error(error.message);
      return json({ ok: true, email: maskEmail(email), unsubscribed: data === true });
    }
    const out = action === 'unsubscribe';
    const { data: changed, error } = await db.rpc('set_email_opt_out', { p_email: email, p_out: out });
    if (error) throw new Error(error.message);
    if (changed) {
      const { error: logError } = await db.from('audit_logs').insert({
        user_email: maskEmail(email), action_type: out ? 'email_unsubscribe' : 'email_resubscribe', resource_type: 'email_preference',
        metadata: { scope: 'job_openings', records: changed, via: req.headers.get('content-type')?.includes('json') ? 'page' : 'one_click' }, success: true,
      });
      if (logError) console.error('[email-unsubscribe] log failed:', logError.message);
    }
    return json({ ok: true, email: maskEmail(email), unsubscribed: out });
  } catch (err) {
    console.error('[email-unsubscribe] failed:', (err as Error).message);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
