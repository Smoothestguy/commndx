import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { sendTemplateEmail } from '../_shared/emailSend.ts';
import { sha256Hex } from '../_shared/applyShortcuts.ts';
import { clearCounters, clientIp, contactSubject, linkSubject, lockWait, sendWait, staffExempt, waitMinutes, wrongTry } from '../_shared/attemptLimits.ts';
import { normalizeContact, codeMessage, hashCode, CODE_TTL_MS, MAX_ATTEMPTS, linkRefusal, needsStaffNotice, NOTICE_WINDOW_MS } from '../_shared/contactVerification.ts';

const context = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('onboarding'), token: z.string().min(8).max(200), devices: z.array(z.string().max(200)).max(20).optional() }),
  z.object({ kind: z.literal('registration'), invite_token: z.string().max(200).optional() }),
  z.object({ kind: z.literal('apply'), posting_id: z.string().uuid(), posting_token: z.string().max(200).optional(), agency_token: z.string().uuid().optional() }),
]);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send'), context, contact_type: z.enum(['email', 'phone']), contact: z.string().min(3).max(255), lang: z.enum(['en', 'es']).optional(), step: z.number().int().min(1).max(20).optional() }),
  z.object({ action: z.literal('verify'), verification_id: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }),
]);

/** null = the request may go on; otherwise the reason it is refused. An onboarding refusal is answered in words the page can show. */
async function contextRefusal(db: ReturnType<typeof service>, c: z.infer<typeof context>): Promise<string | null> {
  // Onboarding: the link alone is not enough; this device must have entered the code sent to the contact on file.
  if (c.kind === 'onboarding') { const r = await db.rpc('onboarding_link_open', { p_token: c.token, p_devices: c.devices ?? [] }); return r.error ? 'link_inactive' : linkRefusal(r.data?.status); }
  if (c.kind === 'registration') return null; // public registration portal; protected by per-contact limits
  let q = db.from('job_postings').select('id').eq('id', c.posting_id).eq('is_open', true);
  if (c.agency_token) { const v = await db.from('vendors').select('id').eq('signup_token', c.agency_token).eq('status', 'active').maybeSingle(); if (!v.data) return 'refused'; }
  else if (c.posting_token) q = q.eq('public_token', c.posting_token); else return 'refused';
  const p = await q.maybeSingle(); return p.data ? null : 'refused';
}

/**
 * Every onboarding code that could not be sent is kept (who, step, why, when). The second failure for the same person
 * within 15 minutes puts one notice in the staff bell so someone can call them. The worker is never contacted here.
 */
async function logOnboardingFailure(db: ReturnType<typeof service>, token: string, f: { step?: number; contact_type?: string; reason: string; detail?: string }) {
  try {
    const t = await db.from('personnel_onboarding_tokens').select('personnel_id').eq('token', token).maybeSingle();
    const personnelId = t.data?.personnel_id ?? null;
    const ins = await db.from('onboarding_code_failures').insert({ personnel_id: personnelId, step: f.step ?? null, contact_type: f.contact_type ?? null, reason: f.reason, detail: f.detail?.slice(0, 300) ?? null }).select('id').single();
    if (ins.error) { console.error('[contact-verification] failure log failed', ins.error.code); return; }
    console.error('[contact-verification] onboarding code not sent', JSON.stringify({ personnel_id: personnelId, step: f.step ?? null, reason: f.reason, detail: f.detail ?? null }));
    if (!personnelId) return;
    const now = Date.now();
    const recent = await db.from('onboarding_code_failures').select('created_at, notified_at').eq('personnel_id', personnelId).gte('created_at', new Date(now - 2 * NOTICE_WINDOW_MS).toISOString());
    if (recent.error || !needsStaffNotice(recent.data ?? [], now)) return;
    await db.from('onboarding_code_failures').update({ notified_at: new Date(now).toISOString() }).eq('id', ins.data.id);
    const person = await db.from('personnel').select('first_name, last_name').eq('id', personnelId).maybeSingle();
    const who = [person.data?.first_name, person.data?.last_name].filter(Boolean).join(' ') || 'A worker';
    if (who.startsWith('ZZ TEST')) return; // made-up people never reach the staff bell
    const why: Record<string, string> = { link_locked: 'their page needs a reload', link_inactive: 'their link is no longer active', rate_limited: 'too many codes were requested', unavailable: 'the code could not be delivered', error: 'the server had a problem' };
    const staff = await db.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
    const rows = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({ user_id, title: `Onboarding problems: ${who}`,
      message: `${who} could not get a confirmation code twice in 15 minutes${f.step ? ` on step ${f.step}` : ''} (${why[f.reason] ?? f.reason}). Call them to help finish onboarding.`,
      notification_type: 'onboarding_problem', is_read: false, priority: 'high', link_url: `/personnel/${personnelId}`, related_id: personnelId, group_key: `onboarding_problem_${personnelId}` }));
    if (rows.length) { const n = await db.from('admin_notifications').insert(rows); if (n.error) console.error('[contact-verification] staff notice failed', n.error.code); }
  } catch (e) { console.error('[contact-verification] failure log error', (e as Error).message); }
}

async function deliver(db: ReturnType<typeof service>, type: 'email' | 'phone', to: string, text: string, code: string, lang: 'en' | 'es'): Promise<boolean> {
  try {
    if (type === 'email') {
      const sent = await sendTemplateEmail(db, 'verification_code', lang, to, { code, expires_minutes: Math.round(CODE_TTL_MS / 60000) });
      if (!sent.ok) console.error('Email code failed', sent.error);
      return sent.ok;
    }
    const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), tok = Deno.env.get('TWILIO_AUTH_TOKEN'), from = Deno.env.get('TWILIO_PHONE_NUMBER');
    if (!sid || !tok || !from) return false;
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${sid}:${tok}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: `+1${to}`, From: from, Body: text }) });
    if (!r.ok) console.error('SMS code failed', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error('Code delivery error', (e as Error).message); return false; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let failed: ((reason: string, detail?: string) => Promise<void>) | null = null;
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    const v = parsed.data, db = service();
    // Attempt limits: office staff are exempt; everyone else is counted per phone/email (and per onboarding link).
    const ip = clientIp(req), exempt = await staffExempt(req);
    if (v.action === 'send' && v.context.kind === 'onboarding') { const token = v.context.token, step = v.step, contact_type = v.contact_type; failed = (reason, detail) => logOnboardingFailure(db, token, { step, contact_type, reason, detail }); }

    if (v.action === 'send') {
      const contact = normalizeContact(v.contact_type, v.contact);
      if (!contact) return json({ error: 'Invalid contact' }, 400);
      const refusal = await contextRefusal(db, v.context);
      if (refusal) { if (!failed) return json({ error: 'Link unavailable' }, 403); await failed(refusal); return json({ sent: false, reason: refusal }); }
      if (!exempt) {
        const subjects = [contactSubject(v.contact_type, contact), ...(v.context.kind === 'onboarding' ? [linkSubject(await sha256Hex(`onboarding:${v.context.token}`))] : [])];
        const locked = await lockWait(db, 'code', subjects);
        if (locked > 0) { await failed?.('rate_limited', 'locked after wrong codes'); return json({ sent: false, reason: 'locked', minutes: waitMinutes(locked) }); }
        const wait = await sendWait(db, subjects[0], ip);
        if (wait > 0) { await failed?.('rate_limited'); return json({ sent: false, reason: 'rate_limited', minutes: waitMinutes(wait) }); }
      }
      if (v.contact_type === 'phone') {
        const opt = await db.from('applicants').select('id').eq('phone', contact).eq('sms_opted_out', true).limit(1);
        if (opt.data?.length) { await failed?.('unavailable', 'texts are turned off for this number'); return json({ sent: false, reason: 'unavailable' }); }
      }
      const id = crypto.randomUUID();
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
      const ins = await db.from('contact_verification_codes').insert({ id, contact_type: v.contact_type, contact, purpose: v.context.kind, code_hash: await hashCode(id, code), expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(), send_status: 'pending' });
      if (ins.error) throw ins.error;
      const ok = await deliver(db, v.contact_type, contact, codeMessage(code), code, v.lang ?? 'en');
      await db.from('contact_verification_codes').update({ send_status: ok ? 'sent' : 'failed' }).eq('id', id);
      if (!ok) await failed?.('unavailable', 'delivery failed');
      return json(ok ? { sent: true, verification_id: id } : { sent: false, reason: 'unavailable' });
    }

    const row = await db.from('contact_verification_codes').select('*').eq('id', v.verification_id).maybeSingle();
    if (row.error) throw row.error;
    const r = row.data;
    if (!r || r.verified_at || r.consumed_at) return json({ verified: false, reason: 'invalid' });
    if (new Date(r.expires_at).getTime() < Date.now()) return json({ verified: false, reason: 'expired' });
    const subjects = [contactSubject(r.contact_type, r.contact)];
    if (!exempt) { const wait = await lockWait(db, 'code', subjects); if (wait > 0) return json({ verified: false, reason: 'locked', minutes: waitMinutes(wait) }); }
    if (r.attempts >= MAX_ATTEMPTS) return json({ verified: false, reason: 'too_many_attempts' });
    const match = (await hashCode(r.id, v.code)) === r.code_hash;
    const upd = await db.from('contact_verification_codes').update(match ? { attempts: r.attempts + 1, verified_at: new Date().toISOString() } : { attempts: r.attempts + 1 }).eq('id', r.id).eq('attempts', r.attempts);
    if (upd.error) throw upd.error;
    if (!match && !exempt) {
      const w = await wrongTry(db, subjects, ip, { kind: r.purpose, contact: r.contact });
      if (w.wait > 0) return json({ verified: false, reason: 'locked', minutes: waitMinutes(w.wait) });
    }
    if (!match) return json({ verified: false, reason: r.attempts + 1 >= MAX_ATTEMPTS ? 'too_many_attempts' : 'wrong_code', attempts_left: Math.max(0, MAX_ATTEMPTS - r.attempts - 1) });
    if (!exempt) await clearCounters(db, subjects);
    return json({ verified: true, proof_id: r.id });
  } catch (e) {
    console.error('contact-verification failed', (e as Error).message);
    await failed?.('error', (e as Error).message);
    return json({ error: 'Verification unavailable' }, 500);
  }
});
