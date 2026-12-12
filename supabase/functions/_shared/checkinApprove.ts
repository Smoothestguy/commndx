// Staff "Approve" on a first-day check-in row marked "Unassigned (no check-in)" (send-site-assignment-sms, action
// "checkin_approve"). The roster change itself is the database function `checkin_approve`, run as the signed-in admin
// or manager. The text is staff pressing Send, never automatic: preview shows the exact wording; between 9 PM and 7 AM
// at the site it is held and goes out at 7 AM (`runApprovalTexts`, from roster-alerts). The link is the person's own
// assignment link; no street address, no pay. A site named "ZZ TEST…" never contacts anyone.
import { z } from 'npm:zod@3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { locationZone } from './locationTime.ts';
import { APPROVAL_LINK, approvalText, approveProblem, inQuietHours, quietEndsAt } from './checkin.ts';
import { reportLabel } from './siteText.ts';
import { sendText, toE164, siteUrl } from './twilioSend.ts';
import { personLanguage } from './emailSend.ts';
import { confirmToken, TEST_SITE_PREFIX } from './checkinRun.ts';
import { confirmationExpiry } from './assignmentConfirm.ts';
import { randomToken, sha256Hex } from './applyShortcuts.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
type Row = Record<string, any>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
const Body = z.discriminatedUnion('mode', [
  z.object({ action: z.literal('checkin_approve'), mode: z.literal('preview'), checkin_id: z.string().uuid() }).strict(),
  z.object({ action: z.literal('checkin_approve'), mode: z.literal('approve'), checkin_id: z.string().uuid(), text: z.boolean() }).strict(),
]);
const SHOWN_LINK = '(their personal assignment link)';

async function facts(db: Db, checkinId: string, now: number) {
  const c = must(await db.from('assignment_checkins').select('id,location_assignment_id,location_id,personnel_id,status,start_at,reinstate_requested_at,approval_text_due_at,approval_text_sent_at').eq('id', checkinId).maybeSingle()) as Row | null;
  if (!c) return null;
  const [loc, p] = await Promise.all([
    db.from('project_locations').select('id,project_id,name,timezone,status,demobe_date').eq('id', c.location_id).maybeSingle(),
    db.from('personnel').select('id,first_name,last_name,phone,applicant_id,deleted_at').eq('id', c.personnel_id).maybeSingle(),
  ].map(async (q) => must(await q) as Row | null));
  if (!loc || !p) return null;
  const project = must(await db.from('projects').select('*').eq('id', loc.project_id).maybeSingle()) as Row | null;
  const zone = locationZone(loc, project ?? {});
  const lang = await personLanguage(db, { personnelId: p.id });
  const phone = toE164(p.phone);
  const blocked = phone ? must(await db.rpc('sms_blocked_for', { p_type: 'personnel', p_id: p.id, p_phone: p.phone })) === true : false;
  const test = String(loc.name).startsWith(TEST_SITE_PREFIX);
  // Why no text can go to this person, in staff words; null when one can.
  const noText = !phone ? 'No phone on file, so no text will be sent.' : blocked ? 'They opted out of texts or are blocked, so no text will be sent.' : test ? 'This is a test site: nothing is sent from it.' : null;
  return { c, loc, project, p, zone, lang, phone, noText, test, quiet: inQuietHours(now, zone),
    text: approvalText(lang, { site: String(loc.name), when: reportLabel(Date.parse(c.start_at), zone, lang) }),
    name: [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Unnamed' };
}
type Facts = NonNullable<Awaited<ReturnType<typeof facts>>>;

/** Sends the approval text now, with the person's own assignment link, and records it. */
async function sendApprovalText(db: Db, f: Facts, o: { now: number; staffId: string | null; staffEmail: string; held?: boolean }): Promise<{ status: 'sent' | 'failed'; reason?: string }> {
  const nowIso = new Date(o.now).toISOString(), aid: string = f.c.location_assignment_id;
  const token = (await confirmToken(aid)) ?? randomToken(24);
  const row = { location_assignment_id: aid, location_id: f.loc.id, personnel_id: f.p.id, token_hash: await sha256Hex(token), report_at: f.c.start_at,
    expires_at: confirmationExpiry(o.now, { demobeDate: f.loc.demobe_date, reportAt: f.c.start_at }), sent_at: nowIso, sent_by: o.staffId, updated_at: nowIso };
  const prior = await db.from('assignment_confirmations').select('id, send_count, declined_at').eq('location_assignment_id', aid).maybeSingle();
  const saved = prior.error ? prior : prior.data
    ? await db.from('assignment_confirmations').update({ ...row, send_count: (prior.data.send_count ?? 1) + 1, ...(prior.data.declined_at ? { declined_at: null, decline_reason: null, received_at: null, opened_at: null, shift_choice: null } : {}) }).eq('id', prior.data.id)
    : await db.from('assignment_confirmations').insert(row);
  let s: { ok: boolean; sid: string | null; error: string | null } = { ok: false, sid: null, error: 'Their personal link could not be made' };
  if (!saved.error && f.phone) s = await sendText(f.phone, f.text.replace(APPROVAL_LINK, `${siteUrl()}/confirm/${token}`));
  const status = s.ok ? 'sent' : 'failed', body = f.text.replace(APPROVAL_LINK, '(private link omitted)');
  const m = await db.from('worker_messages').insert({ personnel_id: f.p.id, location_id: f.loc.id, checkin_id: f.c.id, kind: 'checkin_approved', channel: 'sms', to_hint: f.phone ? `•••-${f.phone.slice(-4)}` : null, body, status, provider_id: s.sid, error: s.error });
  if (f.p.applicant_id) await db.from('applicant_messages').insert({ applicant_id: f.p.applicant_id, channel: 'sms', body, status, error: s.error, twilio_sid: s.sid, created_by: o.staffId });
  const u = await db.from('assignment_checkins').update({ approval_text_due_at: null, ...(s.ok ? { approval_text_sent_at: nowIso } : {}), updated_at: nowIso }).eq('id', f.c.id);
  const a = await db.from('audit_logs').insert({ user_id: o.staffId, user_email: o.staffEmail || 'unknown', action_type: 'checkin_approval_text', resource_type: 'personnel', resource_id: f.p.id, changes_before: {}, changes_after: { text: status },
    metadata: { personnel_name: f.name, location_id: f.loc.id, location_name: f.loc.name, checkin_id: f.c.id, language: f.lang, held_until_7am: !!o.held }, success: s.ok });
  if (m.error || u.error || a.error) console.error('[checkin-approve] log failed', (m.error ?? u.error ?? a.error)?.message);
  return s.ok ? { status } : { status, reason: 'The text could not be delivered to the phone company.' };
}

/** `userDb` carries the staff member's own sign-in, so the database function knows who approved. */
export async function handleCheckinApprove(db: Db, userDb: Db, staff: { id: string; email: string }, raw: unknown): Promise<Response> {
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const v = parsed.data, now = Date.now();
  try {
    const f = await facts(db, v.checkin_id, now);
    if (!f) return json({ error: 'Check-in not found' }, 404);
    if (v.mode === 'preview') {
      const chk = must(await userDb.rpc('checkin_approve', { p_checkin: v.checkin_id, p_check_only: true })) as Row;
      return json({ name: f.name, site: f.loc.name, language: f.lang, requested_back: !!f.c.reinstate_requested_at, allowed: !!chk?.ok, problem: chk?.ok ? null : approveProblem(chk?.reason, chk?.site, chk?.message),
        text: f.text.replace(APPROVAL_LINK, SHOWN_LINK), can_text: !f.noText, no_text_reason: f.noText, quiet: f.quiet, send_at: f.quiet ? new Date(quietEndsAt(now, f.zone)).toISOString() : null, zone: f.zone });
    }
    const done = must(await userDb.rpc('checkin_approve', { p_checkin: v.checkin_id, p_check_only: false })) as Row;
    if (!done?.ok) return json({ approved: false, problem: approveProblem(done?.reason, done?.site, done?.message) });
    if (!v.text) return json({ approved: true, text: 'none' });
    if (f.noText) return json({ approved: true, text: 'skipped', reason: f.noText });
    if (f.quiet) {
      const at = new Date(quietEndsAt(now, f.zone)).toISOString();
      const u = await db.from('assignment_checkins').update({ approval_text_due_at: at, approval_text_sent_at: null }).eq('id', f.c.id);
      if (u.error) return json({ approved: true, text: 'failed', reason: 'The 7 AM text could not be scheduled. Text them from the roster in the morning.' });
      const a = await db.from('audit_logs').insert({ user_id: staff.id, user_email: staff.email || 'unknown', action_type: 'checkin_approval_text', resource_type: 'personnel', resource_id: f.p.id, changes_before: {}, changes_after: { text: 'scheduled', send_at: at },
        metadata: { personnel_name: f.name, location_id: f.loc.id, location_name: f.loc.name, checkin_id: f.c.id, language: f.lang }, success: true });
      if (a.error) console.error('[checkin-approve] audit failed', a.error.message);
      return json({ approved: true, text: 'scheduled', send_at: at, zone: f.zone });
    }
    const r = await sendApprovalText(db, f, { now, staffId: staff.id, staffEmail: staff.email });
    return json({ approved: true, text: r.status, reason: r.reason });
  } catch (e) {
    const msg = (e as Error).message;
    console.error('[checkin-approve] failed:', msg);
    return json({ error: /admin or manager/.test(msg) ? 'Only an admin or manager can approve.' : 'Could not finish. Refresh and check the row before trying again.' }, /admin or manager/.test(msg) ? 403 : 500);
  }
}

/** Approval texts staff chose during quiet hours: sent once 7 AM has come at the site. Anything that changed in the
 *  meantime (unassigned again, opted out, site closed) cancels the text and is logged once. */
export async function runApprovalTexts(db: Db, o: { now: number; dry?: boolean }) {
  const report = { due: 0, sent: 0, held_quiet: 0, cancelled: 0, failed: 0, notes: [] as string[] };
  const due = must(await db.from('assignment_checkins').select('id,kept_by').not('approval_text_due_at', 'is', null).is('approval_text_sent_at', null).lte('approval_text_due_at', new Date(o.now).toISOString()).limit(200)) as Row[];
  for (const d of due) {
    report.due++;
    const f = await facts(db, d.id, o.now);
    if (!f) continue;
    if (f.quiet) { report.held_quiet++; continue; }
    const asg = must(await db.from('location_assignments').select('status,unassigned_at').eq('id', f.c.location_assignment_id).maybeSingle()) as Row | null;
    const why = !['kept', 'checked_in'].includes(f.c.status) || !asg || !['active', 'pending'].includes(asg.status) ? 'no longer on the roster'
      : ['closed', 'complete'].includes(f.loc.status) ? 'site closed' : f.project?.status === 'completed' || ['complete', 'canceled'].includes(String(f.project?.stage ?? '')) ? 'project closed' : f.noText;
    if (why) {
      report.cancelled++; report.notes.push(`${f.name} @ ${f.loc.name}: ${why}`);
      if (o.dry) continue;
      await db.from('assignment_checkins').update({ approval_text_due_at: null }).eq('id', f.c.id);
      await db.from('worker_messages').insert({ personnel_id: f.p.id, location_id: f.loc.id, checkin_id: f.c.id, kind: 'checkin_approved', channel: 'sms', body: f.text.replace(APPROVAL_LINK, '(private link omitted)'), status: 'skipped', error: String(why).slice(0, 300) });
      continue;
    }
    if (o.dry) { report.sent++; report.notes.push(`${f.name} @ ${f.loc.name}: would send`); continue; }
    const r = await sendApprovalText(db, f, { now: o.now, staffId: d.kept_by ?? null, staffEmail: 'held until 7 AM', held: true });
    if (r.status === 'sent') report.sent++; else { report.failed++; report.notes.push(`${f.name} @ ${f.loc.name}: ${r.reason}`); }
  }
  return report;
}
