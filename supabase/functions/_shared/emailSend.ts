// Server side of the system emails: the owner's saved wording (with the built-in wording as the fallback), the
// person's language, the job details for their site, and the one Resend call. Nothing here picks a recipient:
// each sender passes the address it already validated.
import {
  EMAIL_DEFS, SENDERS, COMPANY_TEXT_E164, formatPhone, formatReportDate, renderEmail, toE164,
  type EmailKey, type Extras, type Lang, type StoredTemplate, type Vars,
} from './emailTemplates.ts';
import { unsubscribeLinks } from './unsubscribe.ts';
import { NOT_RECRUITABLE, recruitingGate } from './recruitingGate.ts';

// deno-lint-ignore no-explicit-any
type Db = any;

/** The company text line as "(855) 501-5395", from the number the app texts from. */
export const textNumber = (): string => formatPhone(toE164(Deno.env.get('TWILIO_PHONE_NUMBER'))) || formatPhone(COMPANY_TEXT_E164);
export const publicSiteUrl = (): string => {
  const raw = (Deno.env.get('SITE_URL') || 'https://fairfieldrg.com').trim().replace(/\/$/, '');
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
};

/** Saved wording for one email, or null (built-in wording) when none is saved or it cannot be read. */
export async function loadTemplate(db: Db, key: EmailKey): Promise<StoredTemplate | null> {
  try {
    const { data, error } = await db.from('email_templates').select('subject_en, preheader_en, body_en, subject_es, preheader_es, body_es').eq('template_key', key).maybeSingle();
    if (error) { console.error('[email] template read failed:', error.message); return null; }
    return data ?? null;
  } catch (e) { console.error('[email] template read failed:', (e as Error).message); return null; }
}

/** Spanish when the person chose Spanish (their apply/profile language, else their last invite); else English. */
export async function personLanguage(db: Db, who: { personnelId?: string | null; applicantId?: string | null; email?: string | null }): Promise<Lang> {
  try {
    let applicantId = who.applicantId ?? null, email = who.email ?? null;
    if (who.personnelId) {
      const { data: p } = await db.from('personnel').select('applicant_id, email').eq('id', who.personnelId).maybeSingle();
      applicantId = applicantId ?? p?.applicant_id ?? null; email = email ?? p?.email ?? null;
    }
    let q = db.from('applicants').select('id, consent_language').order('updated_at', { ascending: false }).limit(5);
    if (applicantId) q = q.eq('id', applicantId);
    else if (email) q = q.ilike('email', email.replace(/[%_\\]/g, (c: string) => `\\${c}`));
    else return 'en';
    const { data: rows } = await q;
    const chosen = (rows ?? []).find((r: { consent_language: string | null }) => r.consent_language === 'es' || r.consent_language === 'en');
    if (chosen) return chosen.consent_language === 'es' ? 'es' : 'en';
    const ids = (rows ?? []).map((r: { id: string }) => r.id);
    if (ids.length) {
      const { data: inv } = await db.from('candidate_invite_links').select('language').in('applicant_id', ids).order('created_at', { ascending: false }).limit(1);
      if (inv?.[0]?.language === 'es') return 'es';
    }
  } catch (e) { console.error('[email] language lookup failed:', (e as Error).message); }
  return 'en';
}

const chicagoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
const chicagoDay = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(iso)) : '');

/** Project, site, city/state, position and report date for the person's current placement (pending or active),
 *  else for their latest approved application. Anything unknown is left empty so its line is dropped. */
export async function jobDetails(db: Db, personnelId: string, lang: Lang): Promise<Vars> {
  const out: Vars = {};
  try {
    const { data: a } = await db.from('location_assignments').select('location_id, role_label, source_application_id')
      .eq('personnel_id', personnelId).in('status', ['pending', 'active']).order('assigned_at', { ascending: false }).limit(1).maybeSingle();
    let locationId: string | null = a?.location_id ?? null, applicationId: string | null = a?.source_application_id ?? null;
    let position: string = a?.role_label ?? '';
    if (!applicationId) {
      const { data: p } = await db.from('personnel').select('applicant_id').eq('id', personnelId).maybeSingle();
      if (p?.applicant_id) {
        const { data: app } = await db.from('applications').select('id').eq('applicant_id', p.applicant_id).eq('status', 'approved').order('updated_at', { ascending: false }).limit(1).maybeSingle();
        applicationId = app?.id ?? null;
      }
    }
    let startDay = '', projectId: string | null = null;
    if (applicationId) {
      const { data: app } = await db.from('applications')
        .select('position_id, job_postings ( project_task_orders ( title, start_at, project_id, location_id ) )').eq('id', applicationId).maybeSingle();
      const to = app?.job_postings?.project_task_orders;
      if (to) { startDay = chicagoDay(to.start_at); projectId = to.project_id ?? null; locationId = locationId ?? to.location_id ?? null; }
      if (!position && app?.position_id) {
        const { data: pos } = await db.from('task_order_positions').select('position_label').eq('id', app.position_id).maybeSingle();
        position = pos?.position_label ?? '';
      }
      if (!position) position = to?.title ?? '';
    }
    let mobe = '';
    if (locationId) {
      const { data: loc } = await db.from('project_locations').select('name, city, state, mobe_date, project_id, status').eq('id', locationId).maybeSingle();
      if (loc && loc.status !== 'closed') {
        out.site = loc.name ?? '';
        out.city_state = [loc.city, loc.state].filter(Boolean).join(', ');
        mobe = loc.mobe_date ?? ''; projectId = loc.project_id ?? projectId;
      }
    }
    if (projectId) {
      const { data: pr } = await db.from('projects').select('name').eq('id', projectId).maybeSingle();
      out.project = pr?.name ?? '';
    }
    out.position = position;
    // Only a date that has not passed is a report date: the site's mobe date first, else the request's start.
    const today = chicagoToday();
    const day = [mobe, startDay].find((d) => d && d >= today) ?? '';
    out.report_date = formatReportDate(day, lang);
  } catch (e) { console.error('[email] job details lookup failed:', (e as Error).message); }
  return out;
}

/** `error` value when a job-opening email was not sent because the person unsubscribed. */
export const UNSUBSCRIBED = 'unsubscribed';
export type SendResult = { ok: boolean; id: string | null; error: string | null; subject: string; text: string };

/** Renders one system email and sends it to exactly the address given. */
export async function sendTemplateEmail(db: Db, key: EmailKey, lang: Lang, to: string, vars: Vars, extras: Extras = {},
  opts: { stored?: Partial<StoredTemplate> | null; subjectPrefix?: string; idempotencyKey?: string; test?: boolean } = {}): Promise<SendResult> {
  const stored = opts.stored !== undefined ? opts.stored : await loadTemplate(db, key);
  // Job-opening emails: never to someone who unsubscribed, and always with the one-click unsubscribe link.
  const bulk = !!EMAIL_DEFS[key].bulk;
  let unsub: Awaited<ReturnType<typeof unsubscribeLinks>> = null;
  if (bulk) {
    unsub = await unsubscribeLinks(to, publicSiteUrl());
    if (!unsub) return { ok: false, id: null, error: 'Unsubscribe link not configured', subject: '', text: '' };
    if (!opts.test) {
      const { data: out, error } = await db.rpc('email_opted_out', { p_email: to });
      if (error) return { ok: false, id: null, error: `Opt-out check failed: ${error.message}`, subject: '', text: '' };
      if (out === true) return { ok: false, id: null, error: UNSUBSCRIBED, subject: '', text: '' };
      // Job-opening emails go only to our contract labor and applicants.
      try { if ((await recruitingGate(db, { emails: [to] })).email(to)) return { ok: false, id: null, error: `Not sent: ${NOT_RECRUITABLE}`, subject: '', text: '' }; }
      catch (e) { return { ok: false, id: null, error: (e as Error).message, subject: '', text: '' }; }
    }
  }
  const r = renderEmail(key, lang, stored, { text_number: textNumber(), ...vars, ...(unsub ? { unsubscribe_url: unsub.page } : {}) }, extras);
  const subject = `${opts.subjectPrefix ?? ''}${r.subject}`;
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) return { ok: false, id: null, error: 'Email service not configured', subject, text: r.text };
  const sender = SENDERS[EMAIL_DEFS[key].sender];
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}) },
      body: JSON.stringify({ from: sender.from, to: [to], reply_to: sender.replyTo, subject, html: r.html, text: r.text,
        ...(unsub ? { headers: { 'List-Unsubscribe': `<${unsub.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}) }),
    });
    if (!res.ok) return { ok: false, id: null, error: `Resend HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`, subject, text: r.text };
    const data = await res.json().catch(() => ({}));
    return { ok: true, id: data?.id ?? null, error: null, subject, text: r.text };
  } catch (e) { return { ok: false, id: null, error: (e as Error).message, subject, text: r.text }; }
}
