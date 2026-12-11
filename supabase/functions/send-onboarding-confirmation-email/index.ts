// Public: the "You're all set" email after someone finishes onboarding. The page that calls this is signed out,
// so nothing in the request is trusted except the person's id: the address and name come from their record, the
// email goes out only when their onboarding was completed in the last day, and at most once (provider
// idempotency). Why: this used to send to any address and name a caller typed in.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { isNoEmail } from '../_shared/noEmail.ts';
import { jobDetails, personLanguage, sendTemplateEmail } from '../_shared/emailSend.ts';
import { runAfterOnboarding } from '../_shared/nextStepSend.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 3600_000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);
  try {
    const body = await req.json().catch(() => null);
    const personnelId = body?.personnelId;
    if (typeof personnelId !== 'string' || !UUID.test(personnelId)) return json({ success: false, error: 'Invalid request' }, 400);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: p } = await db.from('personnel').select('id, first_name, email, onboarding_status, onboarding_completed_at').eq('id', personnelId).maybeSingle();
    const since = new Date(Date.now() - DAY_MS).toISOString();
    let recent = !!p?.onboarding_completed_at && p.onboarding_completed_at >= since;
    if (p && !recent) {
      const { data: used } = await db.from('personnel_onboarding_tokens').select('id').eq('personnel_id', personnelId).gte('used_at', since).limit(1);
      recent = !!used?.length;
    }
    // Finished onboarding just now: someone who was sent the site's onboarding text gets their assignment text (once; the
    // scheduled run sends it at 7 AM when it is quiet hours at the site). A failure here never blocks the welcome email.
    if (p && p.onboarding_status === 'completed' && recent) {
      try { await runAfterOnboarding(db, { now: Date.now(), personnelId }); } catch (e) { console.error('[Onboarding Confirmation] assignment text failed:', (e as Error).message); }
    }
    // Same answer whether or not the person exists, so ids cannot be probed.
    if (!p || p.onboarding_status !== 'completed' || !recent || !p.email || isNoEmail(p.email)) return json({ success: true });
    const lang = await personLanguage(db, { personnelId, email: p.email });
    const job = await jobDetails(db, personnelId, lang);
    const sent = await sendTemplateEmail(db, 'onboarding_complete', lang, p.email, { first_name: p.first_name, ...job }, {}, { idempotencyKey: `onboarding-complete/${personnelId}` });
    if (!sent.ok) console.error('[Onboarding Confirmation] Send failed:', sent.error);
    return json({ success: true });
  } catch (e) {
    console.error('[Onboarding Confirmation] Error:', (e as Error).message);
    return json({ success: false, error: 'Could not send' }, 500);
  }
});
