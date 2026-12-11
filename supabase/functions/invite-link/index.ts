// Public: a personal invite link (fairfieldrg.com/i/<code>) texted to one person at one phone.
// A link can be forwarded, so the link alone returns only where it leads, the language of the text and the
// masked last 4 digits. The person's name, prefill and application status come back only after this device
// entered the one-time code sent to that phone (see _shared/linkGate.ts); then the apply page receives a
// normal verified phone proof and continues exactly like the code flow.
// Only a hash of the code is stored. Every open is counted and limited per link in the database.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { insertPhoneProof, sha256Hex } from '../_shared/applyShortcuts.ts';
import { INVITE_CODE_RE } from '../_shared/inviteMessage.ts';
import { Devices, contactsOf, deviceOk, lockedInfo } from '../_shared/linkGate.ts';

const Body = z.object({ action: z.enum(['resolve', 'open']), code: z.string().regex(INVITE_CODE_RE), devices: Devices }).strict();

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
    // The language the text was written in belongs to the link, not to the person's profile.
    const row = await db.from('candidate_invite_links').select('phone, language').eq('code_hash', await sha256Hex(parsed.data.code)).maybeSingle();
    const language = row.data?.language === 'es' ? 'es' : 'en';
    // "resolve" only tells the short link where to go; it never returns anything about the person.
    if (parsed.data.action === 'resolve') return json({ state: state === 'valid' || state === 'used' ? 'locked' : state, posting_token, language });
    if (state !== 'valid' && state !== 'used') return json({ state, posting_token, language });
    const contacts = contactsOf(row.data?.phone, null);
    if (!(await deviceOk(db, contacts, parsed.data.devices))) return json({ state: 'locked', posting_token, language, ...lockedInfo(contacts) });
    if (state === 'used') return json({ state, posting_token, language, application: data.application ?? null });
    const proof_id = await insertPhoneProof(db, data.phone, 'sms_link');
    return json({ state, posting_token, language, proof_id, phone: data.phone, first_name: data.first_name ?? null, position_id: data.position_id ?? null });
  } catch (e) {
    console.error('[invite-link] failed', (e as { code?: string })?.code ?? (e as Error).message);
    return json({ state: 'unavailable' }, 500);
  }
});
