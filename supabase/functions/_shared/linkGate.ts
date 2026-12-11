// Personal links (invite, confirmation, profile, onboarding, application edit, texted apply links) can be
// forwarded, screenshotted or opened on a shared phone, so a link alone never reveals anything about the
// person. Until this device has entered a one-time code sent to the phone (or email) on file, an endpoint may
// return only job facts plus `lockedInfo` (masked last 4 digits). After the code, the device is remembered for
// that contact for 14 days (90 for signing links, 180 for punch links) through a random key kept in the browser's storage; only its hash is stored.
// Texas CUBI / Illinois BIPA and TCPA are not affected: the code text is a transactional reply to a tap.
import { z } from 'npm:zod@3';
import { sha256Hex, normPhone } from './applyShortcuts.ts';
import { isNoEmail } from './noEmail.ts';

export const DEVICE_DAYS = 14;
/** Signing links are used daily, so their devices are remembered longer; punch devices longer still. */
export const SIGNING_DEVICE_DAYS = 90;
export const PUNCH_DEVICE_DAYS = 180;
export const LONG_KINDS = ['punch', 'timesheet', 'document'] as const;
export const isLongKind = (k: string) => (LONG_KINDS as readonly string[]).includes(k);
export const deviceDays = (k: string) => (k === 'punch' ? PUNCH_DEVICE_DAYS : isLongKind(k) ? SIGNING_DEVICE_DAYS : DEVICE_DAYS);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CODE_MINUTES = 10;
export const MAX_CODES_PER_LINK_PER_HOUR = 3;
export const MAX_CODES_PER_CONTACT_PER_HOUR = 5;
export const MAX_CODE_ATTEMPTS = 5;
export const LINK_KINDS = ['invite', 'apply_link', 'quick', 'confirm', 'profile', 'edit', 'onboarding', 'punch', 'timesheet', 'document'] as const;
export type LinkKind = typeof LINK_KINDS[number];

/** Device keys the browser holds (random, never the link). */
export const Devices = z.array(z.string().min(20).max(100)).max(8).optional();

export type Contact = { type: 'phone' | 'email'; value: string };

/** Where a code can go, best first: the mobile on file, else a real email. */
export function contactsOf(phone?: string | null, email?: string | null): Contact[] {
  const out: Contact[] = [];
  const p = normPhone(phone);
  if (p) out.push({ type: 'phone', value: p });
  const e = String(email ?? '').trim().toLowerCase();
  if (e && !isNoEmail(e) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) out.push({ type: 'email', value: e });
  return out;
}

export const maskEmail = (e: string) => `${e.charAt(0)}•••@${e.split('@')[1] ?? ''}`;
export const hintOf = (c: Contact) => (c.type === 'phone' ? c.value.slice(-4) : maskEmail(c.value));

/** The only thing an unverified visitor learns about the person: how a code can reach them, masked. */
export function lockedInfo(contacts: Contact[]) {
  const c = contacts[0];
  return { locked: true as const, channel: c ? (c.type === 'phone' ? 'sms' : 'email') : null, hint: c ? hintOf(c) : null };
}

// deno-lint-ignore no-explicit-any
export async function deviceOk(db: any, contacts: Contact[], devices?: string[] | null, kind?: LinkKind): Promise<boolean> {
  if (!contacts.length || !devices?.length) return false;
  // Signing and punch links accept a device for its whole remembered period; other links only 14 days after the code.
  const { data, error } = await db.rpc(kind && isLongKind(kind) ? '_link_device_ok_long' : '_link_device_ok', { p_contacts: contacts.map((c) => c.value), p_devices: devices });
  if (error) throw error;
  return data === true;
}

export type ResolvedLink = { linkHash: string; contacts: Contact[] };

// deno-lint-ignore no-explicit-any
async function personContacts(db: any, type: 'applicant' | 'personnel', id: string): Promise<Contact[]> {
  if (type === 'personnel') {
    const { data: p } = await db.from('personnel').select('phone, email, applicant_id').eq('id', id).is('deleted_at', null).maybeSingle();
    if (!p) return [];
    let phone = p.phone, email = p.email;
    if ((!normPhone(phone) || !email) && p.applicant_id) {
      const { data: a } = await db.from('applicants').select('phone, email').eq('id', p.applicant_id).maybeSingle();
      phone = normPhone(phone) ? phone : a?.phone; email = email || a?.email;
    }
    return contactsOf(phone, email);
  }
  const { data: a } = await db.from('applicants').select('phone, email').eq('id', id).is('merged_into_id', null).maybeSingle();
  return a ? contactsOf(a.phone, a.email) : [];
}

/** Who a live link belongs to, as the contacts a code may be sent to. Null when the link is not live. */
// deno-lint-ignore no-explicit-any
export async function resolveLink(db: any, kind: LinkKind, token: string): Promise<ResolvedLink | null> {
  const now = new Date().toISOString();
  const linkHash = await sha256Hex(`${kind}:${token}`);
  if (kind === 'invite') {
    if (!/^[A-Za-z0-9]{8}$/.test(token)) return null;
    const { data: l } = await db.from('candidate_invite_links').select('phone, status, expires_at').eq('code_hash', await sha256Hex(token)).maybeSingle();
    if (!l || l.status !== 'sent' || l.expires_at <= now) return null;
    return { linkHash, contacts: contactsOf(l.phone, null) };
  }
  if (kind === 'apply_link') {
    const { data: l } = await db.from('apply_link_tokens').select('phone').eq('token_hash', await sha256Hex(token)).is('used_at', null).gt('expires_at', now).maybeSingle();
    return l ? { linkHash, contacts: contactsOf(l.phone, null) } : null;
  }
  if (kind === 'quick') {
    const { data: q } = await db.from('quick_apply_invites').select('applicant_id, expires_at, used_at').eq('token', token).maybeSingle();
    if (!q || q.used_at || (q.expires_at && q.expires_at <= now)) return null;
    const c = await personContacts(db, 'applicant', q.applicant_id);
    return { linkHash, contacts: c.filter((x) => x.type === 'phone') };
  }
  if (kind === 'confirm') {
    const { data: c } = await db.from('assignment_confirmations').select('personnel_id, expires_at').eq('token_hash', await sha256Hex(token)).maybeSingle();
    if (!c || (c.expires_at && c.expires_at <= now)) return null;
    return { linkHash, contacts: await personContacts(db, 'personnel', c.personnel_id) };
  }
  if (kind === 'profile') {
    const { data: r } = await db.from('profile_update_requests').select('entity_type, entity_id').eq('token_hash', await sha256Hex(token)).gt('expires_at', now).maybeSingle();
    return r ? { linkHash, contacts: await personContacts(db, r.entity_type, r.entity_id) } : null;
  }
  if (kind === 'edit') {
    const { data: a } = await db.from('applications').select('applicant_id').eq('edit_token', token).gt('edit_token_expires_at', now).maybeSingle();
    return a ? { linkHash, contacts: await personContacts(db, 'applicant', a.applicant_id) } : null;
  }
  if (kind === 'punch') {
    if (!UUID.test(token)) return null;
    const { data: t } = await db.from('site_checkin_tokens').select('personnel_id').eq('id', token).gt('expires_at', now).maybeSingle();
    return t ? { linkHash, contacts: await personContacts(db, 'personnel', t.personnel_id) } : null;
  }
  if (kind === 'timesheet') {
    if (!UUID.test(token)) return null;
    const { data: r } = await db.from('timesheet_signature_requests').select('personnel_id, status').eq('token', token).gt('expires_at', now).maybeSingle();
    return r && r.status !== 'cancelled' ? { linkHash, contacts: await personContacts(db, 'personnel', r.personnel_id) } : null;
  }
  if (kind === 'document') {
    if (!UUID.test(token)) return null;
    const { data: d } = await db.from('document_signatures').select('personnel_id, status, expires_at').eq('id', token).maybeSingle();
    if (!d || !['pending', 'signed'].includes(d.status) || (d.expires_at && d.expires_at <= now)) return null;
    return { linkHash, contacts: await personContacts(db, 'personnel', d.personnel_id) };
  }
  const { data: t } = await db.from('personnel_onboarding_tokens').select('personnel_id').eq('token', token).is('used_at', null).is('revoked_at', null).gt('expires_at', now).maybeSingle();
  return t ? { linkHash, contacts: await personContacts(db, 'personnel', t.personnel_id) } : null;
}

/** One-language code text. The last line lets phones offer the code above the keyboard for this site. */
export const codeText = (code: string, lang: 'en' | 'es', host: string) =>
  (lang === 'es'
    ? `Tu codigo de Fairfield es ${code}. Vence en ${CODE_MINUTES} minutos. No lo compartas.`
    : `Your Fairfield code is ${code}. It expires in ${CODE_MINUTES} minutes. Do not share it.`) + `\n\n@${host} #${code}`;
