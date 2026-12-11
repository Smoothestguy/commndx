// Staffing Agency Portal access. Two public actions (a sign-in code by email, checked against the attempt limits)
// and two FF-admin actions (invite, revoke). An email that is not invited gets the same answer as one that is, so
// this endpoint never says who has an account. Made-up "ZZ TEST" agencies are never emailed.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { sendTemplateEmail } from '../_shared/emailSend.ts';
import { clearCounters, clientIp, contactSubject, lockWait, sendWait, waitMinutes, wrongTry } from '../_shared/attemptLimits.ts';
import { CODE_TTL_MS, MAX_ATTEMPTS, codeMessage, hashCode, normalizeContact } from '../_shared/contactVerification.ts';
import { sendText } from '../_shared/twilioSend.ts';
import { ADMIN_ROLES, callerAllowed, getCaller } from '../_shared/requireCaller.ts';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), email: z.string().min(3).max(255) }),
  z.object({ action: z.literal('verify'), verification_id: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }),
  z.object({ action: z.literal('verify_phone'), email: z.string().min(3).max(255), verification_id: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }),
  z.object({ action: z.literal('resend_phone'), email: z.string().min(3).max(255) }),
  z.object({ action: z.literal('invite'), vendor_id: z.string().uuid(), email: z.string().min(3).max(255), full_name: z.string().trim().min(2).max(120), role: z.enum(['agency_admin', 'agency_coordinator']), phone: z.string().max(30).optional() }),
  z.object({ action: z.literal('revoke'), id: z.string().uuid() }),
]);
type Db = ReturnType<typeof service>;
const PURPOSE = 'agency_portal';

async function portalUser(db: Db, email: string) {
  const { data, error } = await db.from('agency_portal_users')
    .select('id, vendor_id, user_id, full_name, role, status, phone, email_verified_until, vendors!inner(name, is_staffing_agency, status, deleted_at)')
    .eq('email', email).in('status', ['invited', 'active']).maybeSingle();
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  const v = (data as any)?.vendors;
  if (!data || !v?.is_staffing_agency || v.status !== 'active' || v.deleted_at) return null;
  // deno-lint-ignore no-explicit-any
  return { ...(data as any), agency: String(v.name ?? '') };
}
/** An account that already belongs to office staff, a worker or a vendor cannot also be an agency login. */
async function accountConflict(db: Db, uid: string): Promise<boolean> {
  const [roles, person, vendor] = await Promise.all([
    db.from('user_roles').select('role').eq('user_id', uid).neq('role', 'vendor').limit(1),
    db.from('personnel').select('id').eq('user_id', uid).limit(1),
    db.from('vendors').select('id').eq('user_id', uid).limit(1),
  ]);
  if (roles.error || person.error || vendor.error) throw roles.error ?? person.error ?? vendor.error;
  return !!(roles.data?.length || person.data?.length || vendor.data?.length);
}
const audit = (db: Db, uid: string | null, email: string, action: string, id: string, metadata: Record<string, unknown>) =>
  db.from('audit_logs').insert({ user_id: uid, user_email: email, action_type: action, resource_type: 'agency_portal_user', resource_id: id, success: true, metadata })
    .then((r: { error: { code?: string } | null }) => { if (r.error) console.error('[agency-portal-access] audit failed', r.error.code); });

const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');

/** Second step for agency admins (owner rule): a code texted to the mobile number FF has on file for them. */
// deno-lint-ignore no-explicit-any
async function sendPhoneStep(db: Db, u: any, ip: string) {
  const phone = normalizeContact('phone', String(u.phone ?? ''));
  if (!phone) return { verified: false, reason: 'no_phone' };
  const subject = contactSubject('phone', phone);
  const locked = await lockWait(db, 'code', [subject]);
  if (locked > 0) return { verified: false, reason: 'locked', minutes: waitMinutes(locked) };
  const wait = await sendWait(db, subject, ip);
  if (wait > 0) return { verified: false, reason: 'rate_limited', minutes: waitMinutes(wait) };
  const id = crypto.randomUUID(), code = newCode();
  const ins = await db.from('contact_verification_codes').insert({ id, contact_type: 'phone', contact: phone, purpose: PURPOSE, code_hash: await hashCode(id, code), expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(), send_status: 'pending' });
  if (ins.error) throw ins.error;
  let ok = true;
  if (!u.agency.startsWith('ZZ TEST')) { const sent = await sendText(`+1${phone}`, codeMessage(code)); ok = sent.ok; if (!ok) console.error('[agency-portal-access] code text failed', sent.error); }
  await db.from('contact_verification_codes').update({ send_status: ok ? 'sent' : 'failed' }).eq('id', id);
  if (!ok) return { verified: false, reason: 'unavailable' };
  return { verified: false, step: 'phone', verification_id: id, phone_last4: phone.slice(-4) };
}

/** Every code passed: link (or create) the account, give it the portal role and start its session. */
// deno-lint-ignore no-explicit-any
async function finish(db: Db, u: any, email: string, ip: string) {
  const now = new Date().toISOString();
  let uid: string | null = u.user_id;
  if (!uid) {
    const prof = await db.from('profiles').select('id').ilike('email', email).limit(1);
    if (prof.error) throw prof.error;
    uid = prof.data?.[0]?.id ?? null;
  }
  if (!uid) {
    const [first, ...rest] = String(u.full_name).trim().split(/\s+/);
    const made = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { first_name: first ?? '', last_name: rest.join(' ') } });
    if (made.error || !made.data?.user) throw made.error ?? new Error('Account could not be created');
    uid = made.data.user.id;
  }
  if (await accountConflict(db, uid)) return { verified: false, reason: 'no_access' };
  const role = await db.from('user_roles').upsert({ user_id: uid, role: 'vendor' }, { onConflict: 'user_id,role', ignoreDuplicates: true });
  if (role.error) throw role.error;
  const upd = await db.from('agency_portal_users').update({ user_id: uid, status: 'active', activated_at: u.status === 'active' ? undefined : now, last_sign_in_at: now, email_verified_until: null }).eq('id', u.id);
  if (upd.error) throw upd.error;
  const link = await db.auth.admin.generateLink({ type: 'magiclink', email });
  const hashed = link.data?.properties?.hashed_token;
  if (link.error || !hashed) throw link.error ?? new Error('Session could not be started');
  const anon = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', { auth: { persistSession: false, autoRefreshToken: false } });
  const session = await anon.auth.verifyOtp({ token_hash: hashed, type: 'magiclink' });
  if (session.error || !session.data?.session) throw session.error ?? new Error('Session could not be started');
  await audit(db, uid, email, 'agency_portal_sign_in', u.id, { vendor_id: u.vendor_id, ip, second_step: u.role === 'agency_admin' ? 'phone' : 'none' });
  return { verified: true, access_token: session.data.session.access_token, refresh_token: session.data.session.refresh_token };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    const v = parsed.data, db = service(), ip = clientIp(req);

    if (v.action === 'start') {
      const email = normalizeContact('email', v.email);
      if (!email) return json({ error: 'Invalid email' }, 400);
      const subject = contactSubject('email', email);
      const locked = await lockWait(db, 'code', [subject]);
      if (locked > 0) return json({ sent: false, reason: 'locked', minutes: waitMinutes(locked) });
      const wait = await sendWait(db, subject, ip);
      if (wait > 0) return json({ sent: false, reason: 'rate_limited', minutes: waitMinutes(wait) });
      const id = crypto.randomUUID();
      const u = await portalUser(db, email);
      if (u) {
        const code = newCode();
        const ins = await db.from('contact_verification_codes').insert({ id, contact_type: 'email', contact: email, purpose: PURPOSE, code_hash: await hashCode(id, code), expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(), send_status: 'pending' });
        if (ins.error) throw ins.error;
        let ok = false;
        if (u.agency.startsWith('ZZ TEST')) ok = true; // made-up agencies are never emailed
        else { const sent = await sendTemplateEmail(db, 'verification_code', 'en', email, { code, expires_minutes: Math.round(CODE_TTL_MS / 60000) }); ok = sent.ok; if (!sent.ok) console.error('[agency-portal-access] code email failed', sent.error); }
        await db.from('contact_verification_codes').update({ send_status: ok ? 'sent' : 'failed' }).eq('id', id);
      }
      return json({ sent: true, verification_id: id });
    }

    if (v.action === 'verify') {
      const row = await db.from('contact_verification_codes').select('*').eq('id', v.verification_id).maybeSingle();
      if (row.error) throw row.error;
      const r = row.data;
      // An id that was never stored (an email that is not invited) is answered like a wrong code.
      if (!r || r.purpose !== PURPOSE || r.verified_at || r.consumed_at) return json({ verified: false, reason: 'wrong' });
      if (new Date(r.expires_at).getTime() < Date.now()) return json({ verified: false, reason: 'expired' });
      const subjects = [contactSubject('email', r.contact)];
      const wait = await lockWait(db, 'code', subjects);
      if (wait > 0) return json({ verified: false, reason: 'locked', minutes: waitMinutes(wait) });
      if (r.attempts >= MAX_ATTEMPTS) return json({ verified: false, reason: 'expired' });
      if ((await hashCode(r.id, v.code)) !== r.code_hash) {
        await db.from('contact_verification_codes').update({ attempts: r.attempts + 1 }).eq('id', r.id);
        const w = await wrongTry(db, subjects, ip, { kind: PURPOSE, contact: r.contact });
        return json(w.wait > 0 ? { verified: false, reason: 'locked', minutes: waitMinutes(w.wait) } : { verified: false, reason: 'wrong', left: w.left });
      }
      const now = new Date().toISOString();
      const used = await db.from('contact_verification_codes').update({ verified_at: now, consumed_at: now }).eq('id', r.id).is('consumed_at', null).select('id').maybeSingle();
      if (used.error) throw used.error;
      if (!used.data) return json({ verified: false, reason: 'wrong' });
      await clearCounters(db, subjects);
      const u = await portalUser(db, r.contact);
      if (!u) return json({ verified: false, reason: 'no_access' });

      // Agency admins need the second code on their phone; coordinators are done after the email code.
      if (u.role !== 'agency_admin') return json(await finish(db, u, r.contact, ip));
      const mark = await db.from('agency_portal_users').update({ email_verified_until: new Date(Date.now() + CODE_TTL_MS).toISOString() }).eq('id', u.id);
      if (mark.error) throw mark.error;
      return json(await sendPhoneStep(db, u, ip));
    }

    if (v.action === 'verify_phone' || v.action === 'resend_phone') {
      const email = normalizeContact('email', v.email);
      const u = email ? await portalUser(db, email) : null;
      // The email step must have passed in the last 10 minutes; anything else looks like a wrong code.
      if (!u || u.role !== 'agency_admin' || !u.email_verified_until || Date.parse(u.email_verified_until) < Date.now()) return json({ verified: false, reason: 'expired' });
      if (v.action === 'resend_phone') return json(await sendPhoneStep(db, u, ip));
      const phone = normalizeContact('phone', String(u.phone ?? ''));
      const row = await db.from('contact_verification_codes').select('*').eq('id', v.verification_id).maybeSingle();
      if (row.error) throw row.error;
      const r = row.data;
      if (!phone || !r || r.purpose !== PURPOSE || r.contact_type !== 'phone' || r.contact !== phone || r.verified_at || r.consumed_at) return json({ verified: false, reason: 'wrong' });
      if (new Date(r.expires_at).getTime() < Date.now()) return json({ verified: false, reason: 'expired' });
      const subjects = [contactSubject('phone', phone)];
      const wait = await lockWait(db, 'code', subjects);
      if (wait > 0) return json({ verified: false, reason: 'locked', minutes: waitMinutes(wait) });
      if (r.attempts >= MAX_ATTEMPTS) return json({ verified: false, reason: 'expired' });
      if ((await hashCode(r.id, v.code)) !== r.code_hash) {
        await db.from('contact_verification_codes').update({ attempts: r.attempts + 1 }).eq('id', r.id);
        const w = await wrongTry(db, subjects, ip, { kind: PURPOSE, contact: phone });
        return json(w.wait > 0 ? { verified: false, reason: 'locked', minutes: waitMinutes(w.wait) } : { verified: false, reason: 'wrong', left: w.left });
      }
      const now = new Date().toISOString();
      const used = await db.from('contact_verification_codes').update({ verified_at: now, consumed_at: now }).eq('id', r.id).is('consumed_at', null).select('id').maybeSingle();
      if (used.error) throw used.error;
      if (!used.data) return json({ verified: false, reason: 'wrong' });
      await clearCounters(db, subjects);
      return json(await finish(db, u, email!, ip));
    }

    // FF admins only from here on.
    const caller = await getCaller(req);
    if (!caller || caller.service || !caller.uid) return json({ error: 'Sign in required' }, 401);
    if (!callerAllowed(caller, ADMIN_ROLES)) return json({ error: 'Admins only' }, 403);
    const me = await db.from('profiles').select('email').eq('id', caller.uid).maybeSingle();
    const myEmail = me.data?.email ?? '';

    if (v.action === 'invite') {
      const email = normalizeContact('email', v.email);
      if (!email) return json({ error: 'Enter a valid email address' }, 400);
      const vendor = await db.from('vendors').select('id, name, is_staffing_agency, status, deleted_at').eq('id', v.vendor_id).maybeSingle();
      if (vendor.error) throw vendor.error;
      if (!vendor.data || vendor.data.deleted_at || vendor.data.status !== 'active') return json({ error: 'This vendor is not active' }, 409);
      if (!vendor.data.is_staffing_agency) return json({ error: 'Mark this vendor as a staffing agency first' }, 409);
      const phone = v.phone?.trim() ? normalizeContact('phone', v.phone) : null;
      if (v.phone?.trim() && !phone) return json({ error: 'Enter a 10-digit mobile number' }, 400);
      if (v.role === 'agency_admin' && !phone) return json({ error: 'Agency admins need a mobile number: they sign in with a second code by text' }, 400);
      const live = await db.from('agency_portal_users').select('id').eq('email', email).neq('status', 'revoked').limit(1);
      if (live.error) throw live.error;
      if (live.data?.length) return json({ error: 'This email already has agency portal access' }, 409);
      const prof = await db.from('profiles').select('id').ilike('email', email).limit(1);
      if (prof.error) throw prof.error;
      const existing = prof.data?.[0]?.id ?? null;
      if (existing && await accountConflict(db, existing)) return json({ error: 'This email already has an account in the app. Use a different email for the agency portal.' }, 409);
      const ins = await db.from('agency_portal_users').insert({ vendor_id: v.vendor_id, email, full_name: v.full_name, role: v.role, phone, invited_by: caller.uid, user_id: existing }).select('id').single();
      if (ins.error) throw ins.error;
      await audit(db, caller.uid, myEmail, 'agency_portal_user_invited', ins.data.id, { vendor_id: v.vendor_id, role: v.role, invited_email: email });
      return json({ ok: true, id: ins.data.id });
    }

    const row = await db.from('agency_portal_users').select('id, vendor_id, user_id, email, status').eq('id', v.id).maybeSingle();
    if (row.error) throw row.error;
    if (!row.data) return json({ error: 'Not found' }, 404);
    if (row.data.status === 'revoked') return json({ ok: true, already: true });
    const upd = await db.from('agency_portal_users').update({ status: 'revoked', revoked_at: new Date().toISOString(), revoked_by: caller.uid }).eq('id', v.id);
    if (upd.error) throw upd.error;
    if (row.data.user_id) {
      const other = await db.from('agency_portal_users').select('id').eq('user_id', row.data.user_id).neq('status', 'revoked').limit(1);
      if (!other.data?.length) await db.from('user_roles').delete().eq('user_id', row.data.user_id).eq('role', 'vendor');
    }
    await audit(db, caller.uid, myEmail, 'agency_portal_user_revoked', v.id, { vendor_id: row.data.vendor_id, revoked_email: row.data.email });
    return json({ ok: true });
  } catch (e) {
    console.error('[agency-portal-access] failed', (e as Error).message);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
});
