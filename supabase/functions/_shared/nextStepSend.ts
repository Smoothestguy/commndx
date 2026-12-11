// "Send next step" and "Text site details" (send-site-assignment-sms, action "next_step"; one path for both).
// Only people unassigned from the project or not on this site's roster are skipped; being before the start date
// never blocks. Staff may set the shift, the report time and which lines go out (opts).
// Preview shows staff the exact wording per message type and who can be reached how; Send goes out only when staff
// press it. Links are minted here, per person, through the existing mechanisms: the onboarding link sender, or the
// assignment's personal token opened as the day-one arrival page (/arrive/…). No punch link is ever sent, and the
// street address goes only in the onboarding-stage text (owner decision: no directions link exists before onboarding).
// One automatic send exists: `runAfterOnboarding`, the same assignment text for someone who got the onboarding text and
// then finished onboarding. A site named "ZZ TEST…" can only be used with an admin "sink" run, which contacts no one.
import { z } from 'npm:zod@3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { shiftAt } from './rosterRules.ts';
import { locationZone } from './locationTime.ts';
import { checkinTimeline, inQuietHours } from './checkin.ts';
import { nextReportAt } from './arrival.ts';
import { dayAt, addDay } from './reconciliation.ts';
import { sendText, toE164, siteUrl } from './twilioSend.ts';
import { sendTemplateEmail, personLanguage, publicSiteUrl } from './emailSend.ts';
import { confirmToken, TEST_SITE_PREFIX } from './checkinRun.ts';
import { confirmationExpiry, shiftOptions } from './assignmentConfirm.ts';
import { randomToken, sha256Hex } from './applyShortcuts.ts';
import { isNoEmail } from './noEmail.ts';
import { afterOnboardingStep, siteAddress, AFTER_ONBOARDING_DAYS, defaultStepText, fillLink, groupKey, nextStage, redactLink, stepChannels, stepTextProblem, whenLabel, NEXT_STEP_MAX, LINK, CONFIRM, type Stage, type StepLang } from './nextStep.ts';
import { contactLine, personShift, pocProblem, renderSiteText, rosterStatus, shiftLine, siteTextSkipReason, siteTextTemplate, tzShort, ROSTER_STATUS, SITE_TEXT_CATEGORY, SITE_TEXT_NAME, type ShiftOption } from './siteText.ts';
import { employerHandlesOnboarding, personKind } from './recruitingGate.ts';
import { noticeBlocked, NOTICE_SKIP } from './noticeGate.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
type Row = Record<string, any>;
export type Staff = { id: string; email: string; admin: boolean; manager: boolean };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
const uuid = z.string().uuid();
// What staff chose in the window: a shift for everyone, another report time, and which lines go out. All optional.
const Opts = z.object({ shift: z.enum(['day', 'night']).optional(), report_at: z.string().max(40).refine((v) => Number.isFinite(Date.parse(v)), 'invalid date').optional(),
  directions: z.boolean().optional(), report: z.boolean().optional(), poc: z.boolean().optional(), confirm: z.boolean().optional() }).strict();
type Opts = z.infer<typeof Opts>;
const common = { action: z.literal('next_step'), location_id: uuid, source: z.enum(['assign', 'site_details']).optional(), opts: Opts.optional() };
const Body = z.discriminatedUnion('mode', [
  z.object({ ...common, mode: z.literal('preview'), personnel_ids: z.array(uuid).min(1).max(100) }).strict(),
  z.object({ ...common, mode: z.literal('send'), dry_run: z.boolean().optional(), sink: z.boolean().optional(),
    groups: z.array(z.object({ key: z.string().max(80), text: z.string().max(NEXT_STEP_MAX + 50), personnel_ids: z.array(uuid).min(1).max(100) }).strict()).min(1).max(40) }).strict(),
]);

type Plan = {
  person: Row; assignment: Row; shift: ShiftOption | null; status: string; stage: Stage; lang: StepLang; text: string; key: string; channels: ReturnType<typeof stepChannels>;
  startAt: number | null; reportAt: number | null; deadlineAt: number | null; checkin: Row | null; timeline: ReturnType<typeof checkinTimeline> | null; startDate: string | null;
};

async function plan(db: Db, locationId: string, ids: string[], now: number, opts: Opts) {
  const loc = must(await db.from('project_locations').select('id,project_id,name,address,city,state,zip,poc_name,poc_phone,timezone,status,mobe_date,demobe_date,day_shift_start,night_shift_start,day_shift_end,night_shift_end,checkin_enabled,checkin_open_hours,checkin_remind_hours,checkin_final_hours,checkin_deadline_hours').eq('id', locationId).maybeSingle()) as Row | null;
  if (!loc) return { error: 'Site not found', status: 404 } as const;
  if (['closed', 'complete'].includes(loc.status)) return { error: 'That site is closed', status: 409 } as const;
  const project = must(await db.from('projects').select('*').eq('id', loc.project_id).maybeSingle()) as Row | null;
  const zone = locationZone(loc, project ?? {});
  const shifts = shiftOptions(loc, project ?? {});
  const saved = (must(await db.from('message_templates').select('content_en,content_es').eq('category', SITE_TEXT_CATEGORY).eq('name', SITE_TEXT_NAME).order('updated_at', { ascending: false }).limit(1)) as Row[])[0] ?? null;
  // "Unassigned from project" is recorded per project: the same person under another project is not affected.
  const gone = new Set((must(await db.from('personnel_current_status').select('personnel_id').eq('status', 'demobilized').eq('project_id', loc.project_id).in('personnel_id', ids)) as Row[]).map((r) => r.personnel_id));
  // Agency and customer personnel: only while on this site's roster (same rule in every sender).
  const offRoster = await noticeBlocked(db, ids, { locationId });
  const nowIso = new Date(now).toISOString();
  const [assignments, people, prefs] = await Promise.all([
    db.from('location_assignments').select('id,personnel_id,status,assigned_at,unassigned_at,shift_choice,report_date,role_label,created_at').eq('location_id', locationId).in('personnel_id', ids).in('status', ['active', 'pending']).order('created_at', { ascending: false }),
    db.from('personnel').select('id,first_name,last_name,phone,email,applicant_id,onboarding_status,onboarding_completed_at,worker_text_exempt,email_bounced_at,deleted_at').in('id', ids),
    db.from('personnel_notification_preferences').select('personnel_id,email_notifications,assignment_notifications').in('personnel_id', ids),
  ].map(async (q) => must(await q) as Row[]));
  const live = assignments.filter((a) => a.status === 'pending' || !a.unassigned_at || a.unassigned_at > nowIso);
  const checkins = live.length ? must(await db.from('assignment_checkins').select('id,location_assignment_id,start_date,status,deadline_at,created_at').in('location_assignment_id', live.map((a) => a.id)).order('created_at', { ascending: false })) as Row[] : [];
  const quiet = inQuietHours(now, zone);
  const address = siteAddress(loc);
  const city = [loc.city, loc.state].filter(Boolean).join(', ');
  const poc = [loc.poc_name, loc.poc_phone].filter(Boolean).join(' ');
  const plans: Plan[] = [], missing: { personnel_id: string; name: string; reason: string }[] = [];
  for (const id of ids) {
    const p = people.find((x) => x.id === id);
    const name = p ? [p.first_name, p.last_name].filter(Boolean).join(' ') : 'Person';
    if (!p || p.deleted_at) { missing.push({ personnel_id: id, name, reason: 'person not found' }); continue; }
    const mine = live.filter((x) => x.personnel_id === id);
    const a = mine.find((x) => x.status === 'active') ?? mine[0];
    const skip = siteTextSkipReason({ onRoster: !!a, unassignedFromProject: gone.has(id) });
    if (skip || !a) { missing.push({ personnel_id: id, name, reason: skip ?? "not on this site's roster" }); continue; }
    if (offRoster.has(id)) { missing.push({ personnel_id: id, name, reason: NOTICE_SKIP }); continue; }
    const ours = !employerHandlesOnboarding(await personKind(db, id));
    // Agency and customer personnel are onboarded by their employer: they never get our onboarding link.
    const onboarded = !ours || !!p.onboarding_completed_at || p.onboarding_status === 'completed';
    const startDate: string | null = a.report_date ?? loc.mobe_date ?? null;
    // Their shift: what staff picked in the window, else their own choice; a two-shift site with none set asks them to choose.
    const shift = personShift(opts.shift ?? a.shift_choice, shifts);
    const myStart = (shift ?? shifts[0]).start;
    const startAt = startDate ? shiftAt(startDate, myStart, zone) : null;
    const stage = nextStage({ onboarded });
    // Day one for someone joining a job already running is their next shift start.
    const today = dayAt(nowIso, zone);
    const override = opts.report_at ? Date.parse(opts.report_at) : null;
    // Report time: what staff typed, else the person's own report date, else the site start date (their next shift once the job is running).
    const reportAt = override ?? (stage === 'arrival' ? nextReportAt(startAt, shiftAt(today, myStart, zone), shiftAt(addDay(today), myStart, zone), now) : startAt != null && now < startAt ? startAt : null);
    const lang = await personLanguage(db, { personnelId: id });
    const rows = checkins.filter((c) => c.location_assignment_id === a.id);
    const checkin = rows.find((c) => c.start_date === startDate) ?? null;
    let deadlineAt: number | null = null, timeline: Plan['timeline'] = null;
    if (stage === 'arrival' && loc.checkin_enabled && startAt != null && now < startAt) {
      if (checkin) deadlineAt = checkin.status === 'booked' ? Date.parse(checkin.deadline_at) : null;
      else {
        timeline = checkinTimeline(startAt, now, { open: loc.checkin_open_hours, remind: loc.checkin_remind_hours, final: loc.checkin_final_hours, deadline: loc.checkin_deadline_hours });
        deadlineAt = timeline.required ? timeline.deadlineAt : null;
      }
    }
    const text = stage === 'arrival'
      ? renderSiteText(siteTextTemplate(saved, lang), {
        site: loc.name, shift: shiftLine(shift, zone, reportAt ?? now, lang),
        report: opts.report === false || reportAt == null ? null : whenLabel(reportAt, zone, lang),
        directions: opts.directions === false ? null : LINK,
        contact: opts.poc === false ? null : contactLine(loc.poc_name, loc.poc_phone),
        // Someone who still has to choose a shift always gets the confirmation link: that is where they choose.
        confirm: opts.confirm === false && shift ? null : CONFIRM,
      })
      : defaultStepText(lang, { site: loc.name, when: reportAt != null ? whenLabel(reportAt, zone, lang) : null, shift: shift ? shiftLine(shift, zone, reportAt ?? now, lang) : null,
        address, contact: contactLine(loc.poc_name, loc.poc_phone) });
    const status = ROSTER_STATUS[rosterStatus({ status: a.status, today, startDate })];
    const phone = toE164(p.phone);
    const blocked = phone ? must(await db.rpc('sms_blocked_for', { p_type: 'personnel', p_id: id, p_phone: p.phone })) === true : true;
    const pref = prefs.find((x) => x.personnel_id === id);
    const channels = stepChannels({
      hasPhone: !!phone, textBlocked: blocked, textExempt: !!p.worker_text_exempt, quiet,
      hasEmail: !isNoEmail(p.email), emailBounced: !!p.email_bounced_at, emailOff: pref?.email_notifications === false,
      // Email wording exists for the onboarding link and for a booking on a site that uses first-day check-in.
      emailWording: stage === 'onboarding' || (stage === 'arrival' && deadlineAt != null),
      allOff: pref?.assignment_notifications === false,
    });
    plans.push({ person: p, assignment: a, shift, status, stage, lang, text, key: groupKey(stage, lang, text), channels, startAt, reportAt, deadlineAt, checkin, timeline, startDate });
  }
  return { loc, project, zone, address, city, quiet, plans, missing, shifts, test: String(loc.name).startsWith(TEST_SITE_PREFIX) } as const;
}

const hint = (phone: string) => `•••-${phone.slice(-4)}`;
const mailHint = (email: string) => `${email.slice(0, 1)}•••@${email.split('@')[1]}`;

type DeliverCtx = { staffId: string | null; staffEmail: string; authHeader: string; sink: boolean; source: string; opts: Opts; now: number; nowIso: string; auto?: boolean };
type Planned = Exclude<Awaited<ReturnType<typeof plan>>, { error: string }>;
/** Sends one person their message (text and/or email), with the links, records and logs that go with it. Used by the
 * staff-pressed send and by the automatic assignment text after onboarding, so both do exactly the same thing. */
async function deliver(db: Db, pl: Planned, x: Plan, text: string, ctx: DeliverCtx): Promise<Row> {
  const { sink, opts, now, nowIso, authHeader } = ctx;
  let early: Row | null = null;
  const p = x.person, a = x.assignment, pid: string = p.id, name = [p.first_name, p.last_name].filter(Boolean).join(' ');
  const edited = text.trim() !== x.text.trim();
  const out: Row = { personnel_id: pid, stage: x.stage, text: null, email: null };
  const record = async (m: Row) => {
    const r = await db.from('worker_messages').insert({ personnel_id: pid, location_id: pl.loc.id, checkin_id: x.checkin?.id ?? null, kind: `next_step_${x.stage}`, ...m });
    if (r.error) console.error('[next-step] message log failed:', r.error.message);
  };
  const phone = toE164(p.phone), email = isNoEmail(p.email) ? null : String(p.email);

  if (sink) {
    if (x.channels.text) { out.text = 'skipped'; await record({ channel: 'sms', to_hint: hint(phone!), body: redactLink(text), status: 'skipped', error: 'test sink: not sent' }); }
    if (x.channels.email) { out.email = 'skipped'; await record({ channel: 'email', to_hint: mailHint(email!), subject: x.stage === 'onboarding' ? 'onboarding_link' : 'booked', body: '(email wording from Settings → Emails)', status: 'skipped', error: 'test sink: not sent' }); }
  } else {
    // 1) The personal link, through the mechanism that already owns it.
    let link: string | null = null, confirmUrl = '', emailDone = false, confirmHash: string | null = null;
    if (x.stage === 'onboarding') {
      const base = `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-personnel-onboarding-email`;
      const person = { personnelId: pid, email: p.email, firstName: p.first_name ?? '', lastName: p.last_name ?? '', lang: x.lang };
      if (x.channels.email) {
        // The onboarding link sender mails its own wording and returns the link it made.
        const r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` }, body: JSON.stringify(person) });
        const d = await r.json().catch(() => ({}));
        emailDone = true;
        out.email = r.ok && d?.success ? 'sent' : 'failed';
        await record({ channel: 'email', to_hint: mailHint(email!), subject: 'Onboarding link', body: '(onboarding_link email)', status: out.email, provider_id: d?.emailId ?? null, error: r.ok ? null : String(d?.error ?? `HTTP ${r.status}`).slice(0, 300) });
        if (r.ok && typeof d?.token === 'string') link = `${publicSiteUrl()}/onboard/${d.token}`;
      }
      if (!link && x.channels.text) {
        const cur = must(await db.from('personnel_onboarding_tokens').select('token').eq('personnel_id', pid).is('used_at', null).is('revoked_at', null).gt('expires_at', new Date(now + 3 * 86400_000).toISOString()).order('created_at', { ascending: false }).limit(1)) as Row[];
        if (cur[0]?.token) link = `${publicSiteUrl()}/onboard/${cur[0].token}`;
        else {
          const r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: authHeader }, body: JSON.stringify({ ...person, email: email ?? 'none@example.invalid', createOnly: true }) });
          const d = await r.json().catch(() => ({}));
          if (r.ok && typeof d?.token === 'string') link = `${publicSiteUrl()}/onboard/${d.token}`;
        }
      }
    } else {
      // The day-one arrival page opens with the assignment's own personal token (the same one /confirm uses).
      const token = (await confirmToken(a.id)) ?? randomToken(24);
      confirmHash = await sha256Hex(token);
      link = `${siteUrl()}/arrive/${token}`; confirmUrl = `${siteUrl()}/confirm/${token}`;
      const reportAt = x.reportAt != null ? new Date(x.reportAt).toISOString() : null;
      const row = { location_assignment_id: a.id, location_id: pl.loc.id, personnel_id: pid, token_hash: confirmHash, report_at: reportAt,
        expires_at: confirmationExpiry(now, { demobeDate: pl.loc.demobe_date, reportAt }), sent_at: nowIso, sent_by: ctx.staffId, updated_at: nowIso };
      const prior = await db.from('assignment_confirmations').select('id, send_count, declined_at').eq('location_assignment_id', a.id).maybeSingle();
      const saved = prior.data
        ? await db.from('assignment_confirmations').update({ ...row, send_count: (prior.data.send_count ?? 1) + 1, ...(prior.data.declined_at ? { declined_at: null, decline_reason: null, received_at: null, opened_at: null, shift_choice: null } : {}) }).eq('id', prior.data.id)
        : await db.from('assignment_confirmations').insert(row);
      // The trip record for that shift (report time for the roster). One that already exists is left alone.
      const workDate = reportAt ? dayAt(reportAt, pl.zone) : null;
      const arr = workDate ? await db.from('assignment_arrivals').select('id, arrived_at').eq('location_assignment_id', a.id).eq('work_date', workDate).maybeSingle() : { data: null, error: null };
      const kept = !workDate || arr.data ? { error: null }
        : await db.from('assignment_arrivals').insert({ location_assignment_id: a.id, location_id: pl.loc.id, personnel_id: pid, report_at: reportAt, work_date: workDate });
      if (prior.error || saved.error || arr.error || kept.error) { link = null; console.error('[next-step] arrival link save failed', (prior.error ?? saved.error ?? arr.error ?? kept.error)?.code); }
    }
    if (!link) { early = { ...out, status: out.email === 'sent' ? 'sent' : 'failed', reason: out.email === 'sent' ? 'Email sent; the text link could not be made' : 'Their link could not be made. Nothing was sent.' }; if (out.email !== 'sent') return early; }

    // 2) The text, exactly as staff left it, from the company number.
    if (link && x.channels.text && phone) {
      const s = await sendText(phone, fillLink(text, link, confirmUrl));
      out.text = s.ok ? 'sent' : 'failed';
      await record({ channel: 'sms', to_hint: hint(phone), body: redactLink(text), status: out.text, provider_id: s.sid, error: s.error });
      if (p.applicant_id) {
        const l = await db.from('applicant_messages').insert({ applicant_id: p.applicant_id, channel: 'sms', body: redactLink(text), status: out.text, error: s.error, twilio_sid: s.sid, created_by: ctx.staffId });
        if (l.error) console.error('[next-step] applicant log failed', l.error.message);
      }
    }
    // 3) The email for a booking (the onboarding email went out above).
    if (link && x.channels.email && email && !emailDone && x.stage === 'arrival' && x.reportAt != null && x.deadlineAt != null) {
      const s = await sendTemplateEmail(db, 'booked', x.lang, email, { first_name: p.first_name, site: pl.loc.name, city_state: pl.city, address: '', position: a.role_label ?? '', // no street address in any message
        report_time: whenLabel(x.reportAt, pl.zone, x.lang), deadline: whenLabel(x.deadlineAt, pl.zone, x.lang), link: confirmUrl || link, directions_link: link });
      out.email = s.ok ? 'sent' : 'failed';
      await record({ channel: 'email', to_hint: mailHint(email), subject: s.subject, body: s.text.split(link).join('(private link omitted)').split(confirmUrl || link).join('(private link omitted)'), status: out.email, provider_id: s.id, error: s.error });
    }
    // The shift staff picked in the window becomes the person's shift once their message went out.
    if (opts.shift && a.shift_choice !== opts.shift && (out.text === 'sent' || out.email === 'sent')) {
      const u = await db.from('location_assignments').update({ shift_choice: opts.shift }).eq('id', a.id);
      if (u.error) console.error('[next-step] shift save failed', u.error.code);
    }
    // A booking on a check-in site: open the check-in now so the automatic "booked" message is not sent on top of this one.
    if (x.stage === 'arrival' && x.timeline && x.startAt != null && x.startDate && (out.text === 'sent' || out.email === 'sent')) {
      const t = x.timeline;
      const c = await db.from('assignment_checkins').insert({ location_assignment_id: a.id, location_id: pl.loc.id, personnel_id: pid, start_date: x.startDate, start_at: new Date(x.startAt).toISOString(),
        status: t.required ? 'booked' : 'not_required', opens_at: new Date(t.opensAt).toISOString(), remind_at: t.remindAt ? new Date(t.remindAt).toISOString() : null,
        final_at: t.finalAt ? new Date(t.finalAt).toISOString() : null, deadline_at: new Date(t.deadlineAt).toISOString(), late_add: t.lateAdd });
      if (c.error && c.error.code !== '23505') console.error('[next-step] check-in open failed', c.error.message);
    }
  }
  const ok = out.text === 'sent' || out.email === 'sent' || sink;
  const log = await db.from('audit_logs').insert({
    user_id: ctx.staffId, user_email: ctx.staffEmail || 'unknown', action_type: 'assignment_next_step_sent', resource_type: 'personnel', resource_id: pid,
    changes_before: {}, changes_after: { stage: x.stage, text: out.text, email: out.email },
    metadata: { ...(ctx.auto ? { automatic: true } : {}), personnel_name: name, location_id: pl.loc.id, location_name: pl.loc.name, location_assignment_id: a.id, language: x.lang, wording_edited: edited, test_sink: sink, source: ctx.source, shift: x.shift?.key ?? null }, success: ok,
  });
  if (log.error) console.error('[next-step] audit failed:', log.error.message);
  return early ?? { ...out, status: ok ? (sink ? 'sink' : 'sent') : 'failed', reason: ok ? undefined : [out.text === 'failed' ? 'the text could not be delivered to the phone company' : null, out.email === 'failed' ? 'the email failed' : null].filter(Boolean).join('; ') || 'The message could not be sent' };
}

export async function handleNextStep(db: Db, staff: Staff, authHeader: string, raw: unknown): Promise<Response> {
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data, now = Date.now(), nowIso = new Date(now).toISOString();
  try {
    const ids = body.mode === 'preview' ? [...new Set(body.personnel_ids)] : [...new Set(body.groups.flatMap((g) => g.personnel_ids))];
    if (ids.length > 100) return json({ error: 'Send to 100 people or fewer at a time' }, 400);
    const opts = body.opts ?? {};
    const pl = await plan(db, body.location_id, ids, now, opts);
    if ('error' in pl) return json({ error: pl.error }, pl.status);
    // Project staff who are not managers may only text site details for a project they belong to.
    if (!staff.manager) {
      const member = body.source === 'site_details' ? must(await db.from('project_assignments').select('id').eq('project_id', pl.loc.project_id).eq('user_id', staff.id).limit(1)) as Row[] : [];
      if (!member.length) return json({ error: 'Forbidden' }, 403);
    }
    if (opts.shift && !pl.shifts.some((s) => s.key === opts.shift)) return json({ error: 'This site does not have that shift' }, 400);

    if (body.mode === 'preview') {
      const groups = new Map<string, { key: string; stage: Stage; lang: StepLang; text: string; people: unknown[] }>();
      for (const x of pl.plans) {
        const g = groups.get(x.key) ?? { key: x.key, stage: x.stage, lang: x.lang, text: x.text, people: [] };
        g.people.push({ status: x.status, shift: x.shift?.key ?? null, report_at: x.reportAt != null ? new Date(x.reportAt).toISOString() : null, personnel_id: x.person.id, name: [x.person.first_name, x.person.last_name].filter(Boolean).join(' '), text: x.channels.text, email: x.channels.email, line: x.channels.line, notes: x.channels.notes,
          to: [x.channels.text ? hint(toE164(x.person.phone)!) : null, x.channels.email ? mailHint(String(x.person.email)) : null].filter(Boolean).join(' · ') });
        groups.set(x.key, g);
      }
      return json({ site: pl.loc.name, project_id: pl.loc.project_id, zone: pl.zone, tz: tzShort(pl.zone, now), shifts: pl.shifts,
        poc: { name: pl.loc.poc_name ?? null, phone: pl.loc.poc_phone ?? null, problem: pocProblem(pl.loc.poc_name, pl.loc.poc_phone) },
        quiet: pl.quiet, test_site: pl.test, groups: [...groups.values()], missing: pl.missing });
    }

    const sink = body.sink === true, dry = body.dry_run === true;
    if (sink && (!staff.admin || !pl.test)) return json({ error: 'Test runs are for admins on a test site only' }, 403);
    // Made-up people on a test site are never contacted.
    if (pl.test && !sink && !dry) return json({ error: 'This is a test site: nothing can be sent from it' }, 409);
    for (const g of body.groups) { const problem = stepTextProblem(g.text, pl.plans.find((q) => q.key === g.key)?.stage ?? 'onboarding'); if (problem) return json({ error: problem }, 400); }

    const results: Row[] = [];
    for (const g of body.groups) for (const pid of new Set(g.personnel_ids)) {
      const x = pl.plans.find((q) => q.person.id === pid);
      if (!x) { results.push({ personnel_id: pid, status: 'skipped', reason: pl.missing.find((m) => m.personnel_id === pid)?.reason ?? 'not on this site' }); continue; }
      // Where the person stands changed since staff read the preview: nothing goes out until they look again.
      if (x.key !== g.key) { results.push({ personnel_id: pid, status: 'changed', reason: 'Their status changed. Open the preview again.' }); continue; }
      if (!x.channels.text && !x.channels.email) { results.push({ personnel_id: pid, status: 'skipped', reason: x.channels.line }); continue; }
      if (dry) { results.push({ personnel_id: pid, status: 'dry_run', text: x.channels.text ? 'would send' : null, email: x.channels.email ? 'would send' : null, stage: x.stage }); continue; }

      results.push(await deliver(db, pl, x, g.text, { staffId: staff.id, staffEmail: staff.email, authHeader, sink, source: body.source ?? 'assign', opts, now, nowIso }));
    }
    return json({ results });
  } catch (e) {
    console.error('[next-step] failed:', (e as Error).message);
    return json({ error: 'Could not prepare the message. Nothing was sent.' }, 500);
  }
}

/** Automatic follow-ups start with people who finish onboarding from this moment on; nobody who finished earlier is texted. */
export const AFTER_ONBOARDING_FROM = '2026-12-11T22:12:00Z';

/** The one automatic send (owner decision, Dec 11 2026): someone who got the onboarding-stage text and has now finished
 * onboarding gets the normal assignment text for that site, once per assignment. Run from `roster-alerts` every 10
 * minutes and right when onboarding completes. Quiet hours hold it until 7 AM at the site (nothing is logged while it
 * waits). Every other reason not to send is logged once, so staff can see it and it is not tried again. */
export async function runAfterOnboarding(db: Db, o: { now: number; dry?: boolean; personnelId?: string }) {
  const report = { checked: 0, sent: 0, held_quiet: 0, skipped: 0, waiting: 0, failed: 0, notes: [] as string[] };
  const nowIso = new Date(o.now).toISOString(), since = new Date(o.now - 30 * 86400_000).toISOString();
  let q = db.from('worker_messages').select('personnel_id, location_id, created_at').eq('kind', 'next_step_onboarding').in('status', ['sent', 'delivered']).gte('created_at', since).order('created_at', { ascending: false }).limit(1000);
  if (o.personnelId) q = q.eq('personnel_id', o.personnelId);
  const pairs = new Map<string, Row>();
  for (const m of must(await q) as Row[]) if (m.personnel_id && m.location_id && !pairs.has(`${m.personnel_id}:${m.location_id}`)) pairs.set(`${m.personnel_id}:${m.location_id}`, m);
  if (!pairs.size) return report;
  const pids = [...new Set([...pairs.values()].map((m) => m.personnel_id as string))];
  const cutoff = new Date(o.now - AFTER_ONBOARDING_DAYS * 86400_000).toISOString();
  const finished = new Map((must(await db.from('personnel').select('id, onboarding_completed_at').in('id', pids).gte('onboarding_completed_at', cutoff > AFTER_ONBOARDING_FROM ? cutoff : AFTER_ONBOARDING_FROM)) as Row[]).map((p) => [p.id as string, p.onboarding_completed_at as string]));
  const todo = [...pairs.values()].filter((m) => finished.has(m.personnel_id));
  if (!todo.length) return report;
  const later = must(await db.from('worker_messages').select('personnel_id, location_id, created_at').eq('kind', 'next_step_arrival').in('personnel_id', todo.map((m) => m.personnel_id)).gte('created_at', since)) as Row[];
  const log = async (x: { personnel_id: string; location_id: string; name: string; site: string }, why: string) => {
    report.skipped++; report.notes.push(`${x.name} @ ${x.site}: ${why}`);
    if (o.dry) return;
    const m = await db.from('worker_messages').insert({ personnel_id: x.personnel_id, location_id: x.location_id, kind: 'next_step_arrival', channel: 'sms', body: '(automatic assignment text after onboarding)', status: 'skipped', error: why.slice(0, 300) });
    const a = await db.from('audit_logs').insert({ user_id: null, user_email: 'system', action_type: 'assignment_next_step_sent', resource_type: 'personnel', resource_id: x.personnel_id, changes_before: {}, changes_after: { stage: 'arrival', text: 'skipped', email: null },
      metadata: { automatic: true, source: 'auto_after_onboarding', personnel_name: x.name, location_id: x.location_id, location_name: x.site, skipped: why }, success: false });
    if (m.error || a.error) console.error('[after-onboarding] skip log failed', (m.error ?? a.error)?.message);
  };
  for (const locId of new Set(todo.map((m) => m.location_id as string))) {
    const mine = todo.filter((m) => m.location_id === locId);
    const pl = await plan(db, locId, mine.map((m) => m.personnel_id), o.now, {});
    // A closed or missing site: nothing goes out and nothing is logged per person; the pair simply ages out.
    if ('error' in pl) { report.skipped += mine.length; report.notes.push(`site ${locId}: ${pl.error}`); continue; }
    const projectClosed = pl.project?.status === 'completed' || ['complete', 'canceled'].includes(String(pl.project?.stage ?? ''));
    const active = pl.plans.map((x) => x.assignment.id);
    const confirmed = new Set(active.length ? (must(await db.from('assignment_confirmations').select('location_assignment_id').in('location_assignment_id', active)) as Row[]).map((r) => r.location_assignment_id) : []);
    for (const m of mine) {
      report.checked++;
      const x = pl.plans.find((q) => q.person.id === m.personnel_id), gone = pl.missing.find((q) => q.personnel_id === m.personnel_id);
      const name = x ? [x.person.first_name, x.person.last_name].filter(Boolean).join(' ') : gone?.name ?? 'Person';
      const who = { personnel_id: m.personnel_id as string, location_id: locId, name, site: String(pl.loc.name) };
      const step = afterOnboardingStep({
        onboardingTextAt: m.created_at, finishedAt: finished.get(m.personnel_id) ?? null, liveFrom: AFTER_ONBOARDING_FROM, now: o.now,
        arrivalLogged: later.some((l) => l.personnel_id === m.personnel_id && l.location_id === locId && l.created_at >= m.created_at), confirmationExists: !!x && confirmed.has(x.assignment.id),
        onRoster: !!x, assignmentActive: x?.assignment.status === 'active' && x.stage === 'arrival', siteClosed: false, projectClosed, testSite: pl.test && !o.dry /* a dry run sends nothing, so it may show what a test site would do */, quiet: pl.quiet,
        canText: !!x?.channels.text, canEmail: !!x?.channels.email, blockedWhy: x?.channels.line,
      });
      if (step.do === 'wait') { report.waiting++; continue; }
      if (step.do === 'hold') { report.held_quiet++; continue; }
      if (step.do === 'skip') {
        // Already sent, finished earlier, test site: nothing to tell staff. The rest is logged once so it shows on the person.
        if (/already sent|before|too long|test site/.test(step.why)) { report.skipped++; continue; }
        await log(who, gone?.reason ?? step.why); continue;
      }
      if (o.dry) { report.sent++; report.notes.push(`${name} @ ${pl.loc.name}: would send`); continue; }
      const r = await deliver(db, pl, x!, x!.text, { staffId: null, staffEmail: 'system', authHeader: '', sink: false, source: 'auto_after_onboarding', opts: {}, now: o.now, nowIso, auto: true });
      if (r.status === 'sent') report.sent++; else { report.failed++; report.notes.push(`${name} @ ${pl.loc.name}: ${r.reason ?? 'failed'}`); }
    }
  }
  return report;
}
