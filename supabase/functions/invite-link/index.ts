// Public: a personal invite link (fairfieldrg.com/i/<code>) texted to one person at one phone.
// The link was delivered by text to that number, which is the same proof of the phone as a texted code, so a
// valid link yields a fresh verified phone proof and the apply page continues exactly like the code flow.
// Only a hash of the code is stored. Every open is counted and limited per link in the database; a link that is
// expired, used, never delivered, or whose person no longer has that phone gives no proof and no personal data.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { insertPhoneProof } from '../_shared/applyShortcuts.ts';
import { INVITE_CODE_RE } from '../_shared/inviteMessage.ts';

const Body = z.object({ action: z.enum(['resolve', 'open']), code: z.string().regex(INVITE_CODE_RE) }).strict();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ state: 'invalid' });
    const db = service();
    const { data, error } = await db.rpc('_invite_link_open', { p_code: parsed.data.code });
    if (error) throw error;
    const state = String(data?.state ?? 'invalid');
    const posting_token = data?.posting_token ?? null;
    // "resolve" only tells the short link where to go; it never returns anything about the person.
    if (parsed.data.action === 'resolve') return json({ state, posting_token });
    if (state === 'used') return json({ state, posting_token, application: data.application ?? null });
    if (state !== 'valid') return json({ state, posting_token });
    const proof_id = await insertPhoneProof(db, data.phone, 'sms_link');
    return json({ state, posting_token, proof_id, phone: data.phone, first_name: data.first_name ?? null, position_id: data.position_id ?? null });
  } catch (e) {
    console.error('[invite-link] failed', (e as { code?: string })?.code ?? (e as Error).message);
    return json({ state: 'unavailable' }, 500);
  }
});
