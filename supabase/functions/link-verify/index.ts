// Public: the one-time code behind every personal link. "start" sends a 6-digit code to the phone (or email)
// already on file for the link's person; the visitor never types or sees that contact. "check" verifies it and
// remembers this device for that contact for 14 days. Limits: codes per link and per contact per hour, tries
// per code. Only hashes of the link, the code and the device key are stored.
// Attempt limits (_shared/attemptLimits.ts): five wrong codes lock the link and the phone, code sends are limited per
// phone per hour and day, a correct code clears the counters. Office staff are exempt; the punch link keeps its own
// older limits so a lock can never block a clock-in. Every refusal carries `minutes` for the one wait wording.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { insertPhoneProof, randomToken, sha256Hex } from '../_shared/applyShortcuts.ts';
import { hashCode } from '../_shared/contactVerification.ts';
import { sendText, siteUrl } from '../_shared/twilioSend.ts';
import { sendTemplateEmail } from '../_shared/emailSend.ts';
import {
  CODE_MINUTES, LINK_KINDS, MAX_CODES_PER_CONTACT_PER_HOUR, MAX_CODES_PER_LINK_PER_HOUR, MAX_CODE_ATTEMPTS,
  Devices, codeText, deviceDays, deviceOk, hintOf, lockedInfo, resolveLink, type Contact,
} from '../_shared/linkGate.ts';
import { clearCounters, clientIp, contactSubject, limits, linkSubject, lockWait, sendWait, staffExempt, waitMinutes, wrongTry } from '../_shared/attemptLimits.ts';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), kind: z.enum(LINK_KINDS), token: z.string().min(8).max(200), lang: z.enum(['en', 'es']).optional() }).strict(),
  // Older quick-apply / workforce invite links: after the code, a normal verified phone proof for the apply page.
  z.object({ action: z.literal('unlock'), kind: z.literal('quick'), token: z.string().min(8).max(200), devices: Devices }).strict(),
  z.object({ action: z.literal('check'), challenge_id: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).strict(),
]);

// deno-lint-ignore no-explicit-any
async function deliver(db: any, c: Contact, code: string, lang: 'en' | 'es'): Promise<boolean> {
  // The site address may be stored with or without https://.
  const host = siteUrl().replace(/^https?:\/\//i, '').split('/')[0];
  if (c.type === 'phone') return (await sendText(`+1${c.value}`, codeText(code, lang, host))).ok;
  return (await sendTemplateEmail(db, 'verification_code', lang, c.value, { code, expires_minutes: CODE_MINUTES })).ok;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    const v = parsed.data, db = service();
    const ip = clientIp(req), exempt = await staffExempt(req);

    if (v.action === 'start') {
      const link = await resolveLink(db, v.kind, v.token);
      if (!link) return json({ sent: false, reason: 'unavailable' });
      if (!link.contacts.length) return json({ sent: false, reason: 'no_contact' });
      const gated = v.kind !== 'punch' && !exempt;
      if (gated) {
        const wait = await lockWait(db, 'code', [linkSubject(link.linkHash), ...link.contacts.map((c) => contactSubject(c.type, c.value))]);
        if (wait > 0) return json({ sent: false, reason: 'locked', minutes: waitMinutes(wait) });
      }
      const perHour = gated ? (await limits(db)).sends_per_hour : MAX_CODES_PER_LINK_PER_HOUR;
      const since = new Date(Date.now() - 3600_000).toISOString();
      const perLink = await db.from('link_codes').select('id', { count: 'exact', head: true }).eq('link_hash', link.linkHash).gte('created_at', since);
      if (perLink.error) throw perLink.error;
      if (!exempt && (perLink.count ?? 0) >= perHour) return json({ sent: false, reason: 'rate_limited', minutes: 60 });
      const lang = v.lang ?? 'en';
      for (const c of link.contacts) {
        if (gated) {
          // Per phone (or email): counted across every link and code page.
          const wait = await sendWait(db, contactSubject(c.type, c.value), ip);
          if (wait > 0) return json({ sent: false, reason: 'rate_limited', minutes: waitMinutes(wait) });
        } else if (!exempt) {
          const perContact = await db.from('link_codes').select('id', { count: 'exact', head: true }).eq('contact', c.value).gte('created_at', since);
          if (perContact.error) throw perContact.error;
          if ((perContact.count ?? 0) >= MAX_CODES_PER_CONTACT_PER_HOUR) return json({ sent: false, reason: 'rate_limited', minutes: 60 });
        }
        const id = crypto.randomUUID();
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
        const ins = await db.from('link_codes').insert({
          id, link_kind: v.kind, link_hash: link.linkHash, contact_type: c.type, contact: c.value, code_hash: await hashCode(id, code),
          expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(),
        });
        if (ins.error) throw ins.error;
        const ok = await deliver(db, c, code, lang);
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
    const subjects = [linkSubject(r.link_hash), contactSubject(r.contact_type, r.contact)];
    const gated = r.link_kind !== 'punch' && !exempt;
    if (gated) { const wait = await lockWait(db, 'code', subjects); if (wait > 0) return json({ verified: false, reason: 'locked', minutes: waitMinutes(wait) }); }
    if (r.attempts >= MAX_CODE_ATTEMPTS) return json({ verified: false, reason: 'too_many_attempts' });
    const match = (await hashCode(r.id, v.code)) === r.code_hash;
    // The attempt counter moves with a compare-and-set, so parallel guesses cannot exceed the limit.
    const upd = await db.from('link_codes').update(match ? { attempts: r.attempts + 1, verified_at: new Date().toISOString() } : { attempts: r.attempts + 1 })
      .eq('id', r.id).eq('attempts', r.attempts).is('verified_at', null).select('id').maybeSingle();
    if (upd.error) throw upd.error;
    if (!upd.data) return json({ verified: false, reason: 'invalid' });
    if (!match && gated) {
      const w = await wrongTry(db, subjects, ip, { kind: r.link_kind, contact: r.contact });
      if (w.wait > 0) return json({ verified: false, reason: 'locked', minutes: waitMinutes(w.wait) });
    }
    if (!match) return json({ verified: false, reason: r.attempts + 1 >= MAX_CODE_ATTEMPTS ? 'too_many_attempts' : 'wrong_code', attempts_left: Math.max(0, MAX_CODE_ATTEMPTS - r.attempts - 1) });
    if (gated) await clearCounters(db, subjects);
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
