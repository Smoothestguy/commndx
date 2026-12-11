// Public: the one-time code behind every personal link. "start" sends a 6-digit code to the phone (or email)
// already on file for the link's person; the visitor never types or sees that contact. "check" verifies it and
// remembers this device for that contact for 14 days. Limits: codes per link and per contact per hour, tries
// per code. Only hashes of the link, the code and the device key are stored.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { insertPhoneProof, randomToken, sha256Hex } from '../_shared/applyShortcuts.ts';
import { hashCode } from '../_shared/contactVerification.ts';
import { sendText, siteUrl } from '../_shared/twilioSend.ts';
import {
  CODE_MINUTES, LINK_KINDS, MAX_CODES_PER_CONTACT_PER_HOUR, MAX_CODES_PER_LINK_PER_HOUR, MAX_CODE_ATTEMPTS,
  Devices, codeText, deviceDays, deviceOk, hintOf, lockedInfo, resolveLink, type Contact,
} from '../_shared/linkGate.ts';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), kind: z.enum(LINK_KINDS), token: z.string().min(8).max(200), lang: z.enum(['en', 'es']).optional() }).strict(),
  // Older quick-apply / workforce invite links: after the code, a normal verified phone proof for the apply page.
  z.object({ action: z.literal('unlock'), kind: z.literal('quick'), token: z.string().min(8).max(200), devices: Devices }).strict(),
  z.object({ action: z.literal('check'), challenge_id: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).strict(),
]);

async function deliver(c: Contact, code: string, lang: 'en' | 'es'): Promise<boolean> {
  // The site address may be stored with or without https://.
  const host = siteUrl().replace(/^https?:\/\//i, '').split('/')[0];
  if (c.type === 'phone') return (await sendText(`+1${c.value}`, codeText(code, lang, host))).ok;
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Fairfield Response Group <admin@fairfieldrg.com>', to: [c.value],
        subject: lang === 'es' ? 'Tu código de Fairfield' : 'Your Fairfield code',
        text: lang === 'es' ? `Tu código de Fairfield es ${code}. Vence en ${CODE_MINUTES} minutos. No lo compartas.` : `Your Fairfield code is ${code}. It expires in ${CODE_MINUTES} minutes. Do not share it.`,
      }),
    });
    return r.ok;
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    const v = parsed.data, db = service();

    if (v.action === 'start') {
      const link = await resolveLink(db, v.kind, v.token);
      if (!link) return json({ sent: false, reason: 'unavailable' });
      if (!link.contacts.length) return json({ sent: false, reason: 'no_contact' });
      const since = new Date(Date.now() - 3600_000).toISOString();
      const perLink = await db.from('link_codes').select('id', { count: 'exact', head: true }).eq('link_hash', link.linkHash).gte('created_at', since);
      if (perLink.error) throw perLink.error;
      if ((perLink.count ?? 0) >= MAX_CODES_PER_LINK_PER_HOUR) return json({ sent: false, reason: 'rate_limited' });
      const lang = v.lang ?? 'en';
      for (const c of link.contacts) {
        const perContact = await db.from('link_codes').select('id', { count: 'exact', head: true }).eq('contact', c.value).gte('created_at', since);
        if (perContact.error) throw perContact.error;
        if ((perContact.count ?? 0) >= MAX_CODES_PER_CONTACT_PER_HOUR) return json({ sent: false, reason: 'rate_limited' });
        const id = crypto.randomUUID();
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
        const ins = await db.from('link_codes').insert({
          id, link_kind: v.kind, link_hash: link.linkHash, contact_type: c.type, contact: c.value, code_hash: await hashCode(id, code),
          expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(),
        });
        if (ins.error) throw ins.error;
        const ok = await deliver(c, code, lang);
        await db.from('link_codes').update({ send_status: ok ? 'sent' : 'failed' }).eq('id', id);
        // A text that cannot be delivered (for example after STOP) falls back to the email on file.
        if (ok) return json({ sent: true, challenge_id: id, channel: c.type === 'phone' ? 'sms' : 'email', hint: hintOf(c) });
      }
      return json({ sent: false, reason: 'undeliverable' });
    }

    if (v.action === 'unlock') {
      const link = await resolveLink(db, v.kind, v.token);
      if (!link) return json({ state: 'unavailable' });
      if (!(await deviceOk(db, link.contacts, v.devices))) return json({ state: 'locked', ...lockedInfo(link.contacts) });
      const phone = link.contacts[0].value;
      return json({ state: 'valid', proof_id: await insertPhoneProof(db, phone, 'sms_link'), phone });
    }

    const row = await db.from('link_codes').select('*').eq('id', v.challenge_id).maybeSingle();
    if (row.error) throw row.error;
    const r = row.data;
    if (!r || r.verified_at || r.send_status !== 'sent') return json({ verified: false, reason: 'invalid' });
    if (new Date(r.expires_at).getTime() < Date.now()) return json({ verified: false, reason: 'expired' });
    if (r.attempts >= MAX_CODE_ATTEMPTS) return json({ verified: false, reason: 'too_many_attempts' });
    const match = (await hashCode(r.id, v.code)) === r.code_hash;
    // The attempt counter moves with a compare-and-set, so parallel guesses cannot exceed the limit.
    const upd = await db.from('link_codes').update(match ? { attempts: r.attempts + 1, verified_at: new Date().toISOString() } : { attempts: r.attempts + 1 })
      .eq('id', r.id).eq('attempts', r.attempts).is('verified_at', null).select('id').maybeSingle();
    if (upd.error) throw upd.error;
    if (!upd.data) return json({ verified: false, reason: 'invalid' });
    if (!match) return json({ verified: false, reason: r.attempts + 1 >= MAX_CODE_ATTEMPTS ? 'too_many_attempts' : 'wrong_code', attempts_left: Math.max(0, MAX_CODE_ATTEMPTS - r.attempts - 1) });
    const device = randomToken(32);
    const ins = await db.from('link_devices').insert({
      contact_type: r.contact_type, contact: r.contact, token_hash: await sha256Hex(device), link_kind: r.link_kind,
      expires_at: new Date(Date.now() + deviceDays(r.link_kind) * 86400_000).toISOString(),
    });
    if (ins.error) throw ins.error;
    return json({ verified: true, device, days: deviceDays(r.link_kind) });
  } catch (e) {
    console.error('[link-verify] failed', (e as { code?: string })?.code ?? (e as Error).message);
    return json({ error: 'Verification unavailable' }, 500);
  }
});
