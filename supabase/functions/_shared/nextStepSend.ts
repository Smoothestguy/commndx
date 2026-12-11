// "Send next step" behind the existing Text site details endpoint (send-site-assignment-sms, action "next_step").
// Preview shows staff the exact wording per message type and who can be reached how; Send goes out only when staff
// press it. Links are minted here, per person, through the existing mechanisms: the onboarding link sender, or the
// assignment's personal token opened as the day-one arrival page (/arrive/…). No street address and no punch link
// are ever sent. Nothing is sent automatically, and a site named "ZZ TEST…" can only be used with an admin "sink"
// run, which contacts no one.
import { z } from 'npm:zod@3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { shiftAt, workerShift } from './rosterRules.ts';
import { locationZone } from './locationTime.ts';
import { checkinTimeline, inQuietHours } from './checkin.ts';
import { nextReportAt } from './arrival.ts';
import { dayAt, addDay } from './reconciliation.ts';
import { sendText, toE164, siteUrl } from './twilioSend.ts';
import { sendTemplateEmail, personLanguage, publicSiteUrl } from './emailSend.ts';
import { confirmToken, TEST_SITE_PREFIX } from './checkinRun.ts';
import { confirmationExpiry } from './assignmentConfirm.ts';
import { randomToken, sha256Hex } from './applyShortcuts.ts';
import { isNoEmail } from './noEmail.ts';
import { defaultStepText, fillLink, groupKey, nextStage, redactLink, stepChannels, stepTextProblem, whenLabel, NEXT_STEP_MAX, type Stage, type StepLang } from './nextStep.ts';
import { employerHandlesOnboarding, personKind } from './recruitingGate.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
type Row = Record<string, any>;
export type Staff = { id: string; email: string; admin: boolean };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
const uuid = z.string().uuid();
const Body = z.discriminatedUnion('mode', [
  z.object({ action: z.literal('next_step'), mode: z.literal('preview'), location_id: uuid, personnel_ids: z.array(uuid).min(1).max(50) }).strict(),
  z.object({ action: z.literal('next_step'), mode: z.literal('send'), location_id: uuid, dry_run: z.boolean().optional(), sink: z.boolean().optional(),
    groups: z.array(z.object({ key: z.string().max(80), text: z.string().max(NEXT_STEP_MAX + 50), personnel_ids: z.array(uuid).min(1).max(50) }).strict()).min(1).max(20) }).strict(),
]);

type Plan = {
  person: Row; assignment: Row; stage: Stage; lang: StepLang; text: string; key: string; channels: ReturnType<typeof stepChannels>;
  startAt: number | null; reportAt: number | null; deadlineAt: number | null; checkin: Row | null; timeline: ReturnType<typeof checkinTimeline> | null; startDate: string | null;
};

async function plan(db: Db, locationId: string, ids: string[], now: number) {
  const loc = must(await db.from('project_locations').select('id,project_id,name,address,city,state,zip,poc_name,poc_phone,timezone,status,mobe_date,demobe_date,day_shift_start,night_shift_start,checkin_enabled,checkin_open_hours,checkin_remind_hours,checkin_final_hours,checkin_deadline_hours').eq('id', locationId).maybeSingle()) as Row | null;
  if (!loc) return { error: 'Site not found', status: 404 } as const;
  if (['closed', 'complete'].includes(loc.status)) return { error: 'That site is closed', status: 409 } as const;
  const project = must(await db.from('projects').select('*').eq('id', loc.project_id).maybeSingle()) as Row | null;
  const zone = locationZone(loc, project ?? {});
  const dayStart = loc.day_shift_start || project?.day_shift_start || '06:00', nightStart = loc.night_shift_start || project?.night_shift_start || '18:00';
  const nowIso = new Date(now).toISOString();
  const [assignments, people, prefs] = await Promise.all([
    db.from('location_assignments').select('id,personnel_id,status,assigned_at,unassigned_at,shift_choice,report_date,role_label,created_at').eq('location_id', locationId).in('personnel_id', ids).in('status', ['active', 'pending']).order('created_at', { ascending: false }),
    db.from('personnel').select('id,first_name,last_name,phone,email,applicant_id,onboarding_status,onboarding_completed_at,worker_text_exempt,email_bounced_at,deleted_at').in('id', ids),
    db.from('personnel_notification_preferences').select('personnel_id,email_notifications,assignment_notifications').in('personnel_id', ids),
  ].map(async (q) => must(await q) as Row[]));
  const live = assignments.filter((a) => a.status === 'pending' || !a.unassigned_at || a.unassigned_at > nowIso);
  const checkins = live.length ? must(await db.from('assignment_checkins').select('id,location_assignment_id,start_date,status,deadline_at,created_at').in('location_assignment_id', live.map((a) => a.id)).order('created_at', { ascending: false })) as Row[] : [];
  const quiet = inQuietHours(now, zone);
  const address = [loc.address, [loc.city, [loc.state, loc.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  const city = [loc.city, loc.state].filter(Boolean).join(', ');
  const poc = [loc.poc_name, loc.poc_phone].filter(Boolean).join(' ');
  const plans: Plan[] = [], missing: { personnel_id: string; name: string; reason: string }[] = [];
  for (const id of ids) {
    const p = people.find((x) => x.id === id);
    const name = p ? [p.first_name, p.last_name].filter(Boolean).join(' ') : 'Person';
    if (!p || p.deleted_at) { missing.push({ personnel_id: id, name, reason: 'person not found' }); continue; }
    const mine = live.filter((x) => x.personnel_id === id);
    const a = mine.find((x) => x.status === 'active') ?? mine[0];
    if (!a) { missing.push({ personnel_id: id, name, reason: 'not on this site' }); continue; }
    const ours = !employerHandlesOnboarding(await personKind(db, id));
    // Agency and customer personnel are onboarded by their employer: they never get our onboarding link.
    const onboarded = !ours || !!p.onboarding_completed_at || p.onboarding_status === 'completed';
    if (onboarded && a.status !== 'active') { missing.push({ personnel_id: id, name, reason: 'still pending on this site' }); continue; }
    const startDate: string | null = a.report_date ?? loc.mobe_date ?? null;
    const myStart = String(workerShift(a.shift_choice) === 'night' ? nightStart : dayStart).slice(0, 5);
    const startAt = startDate ? shiftAt(startDate, myStart, zone) : null;
    const stage = nextStage({ onboarded });
    // Day one for someone joining a job already running is their next shift start.
    const today = dayAt(nowIso, zone);
    const reportAt = stage === 'arrival' ? nextReportAt(startAt, shiftAt(today, myStart, zone), shiftAt(addDay(today), myStart, zone), now) : startAt != null && now < startAt ? startAt : null;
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
    const text = defaultStepText(stage, lang, { site: loc.name, city, start: reportAt != null ? whenLabel(reportAt, zone, lang) : null });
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
    plans.push({ person: p, assignment: a, stage, lang, text, key: groupKey(stage, lang, text), channels, startAt, reportAt, deadlineAt, checkin, timeline, startDate });
  }
  return { loc, zone, address, city, quiet, plans, missing, test: String(loc.name).startsWith(TEST_SITE_PREFIX) } as const;
}

const hint = (phone: string) => `•••-${phone.slice(-4)}`;
const mailHint = (email: string) => `${email.slice(0, 1)}•••@${email.split('@')[1]}`;

export async function handleNextStep(db: Db, staff: Staff, authHeader: string, raw: unknown): Promise<Response> {
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data, now = Date.now(), nowIso = new Date(now).toISOString();
  try {
    const ids = body.mode === 'preview' ? [...new Set(body.personnel_ids)] : [...new Set(body.groups.flatMap((g) => g.personnel_ids))];
    if (ids.length > 50) return json({ error: 'Send to 50 people or fewer at a time' }, 400);
    const pl = await plan(db, body.location_id, ids, now);
    if ('error' in pl) return json({ error: pl.error }, pl.status);

    if (body.mode === 'preview') {
      const groups = new Map<string, { key: string; stage: Stage; lang: StepLang; text: string; people: unknown[] }>();
      for (const x of pl.plans) {
        const g = groups.get(x.key) ?? { key: x.key, stage: x.stage, lang: x.lang, text: x.text, people: [] };
        g.people.push({ personnel_id: x.person.id, name: [x.person.first_name, x.person.last_name].filter(Boolean).join(' '), text: x.channels.text, email: x.channels.email, line: x.channels.line, notes: x.channels.notes,
          to: [x.channels.text ? hint(toE164(x.person.phone)!) : null, x.channels.email ? mailHint(String(x.person.email)) : null].filter(Boolean).join(' · ') });
        groups.set(x.key, g);
      }
      return json({ site: pl.loc.name, quiet: pl.quiet, test_site: pl.test, groups: [...groups.values()], missing: pl.missing });
    }

    const sink = body.sink === true, dry = body.dry_run === true;
    if (sink && (!staff.admin || !pl.test)) return json({ error: 'Test runs are for admins on a test site only' }, 403);
    // Made-up people on a test site are never contacted.
    if (pl.test && !sink && !dry) return json({ error: 'This is a test site: nothing can be sent from it' }, 409);
    for (const g of body.groups) { const problem = stepTextProblem(g.text); if (problem) return json({ error: problem }, 400); }

    const results: Row[] = [];
    for (const g of body.groups) for (const pid of new Set(g.personnel_ids)) {
      const x = pl.plans.find((q) => q.person.id === pid);
      if (!x) { results.push({ personnel_id: pid, status: 'skipped', reason: pl.missing.find((m) => m.personnel_id === pid)?.reason ?? 'not on this site' }); continue; }
      // Where the person stands changed since staff read the preview: nothing goes out until they look again.
      if (x.key !== g.key) { results.push({ personnel_id: pid, status: 'changed', reason: 'Their status changed. Open the preview again.' }); continue; }
      if (!x.channels.text && !x.channels.email) { results.push({ personnel_id: pid, status: 'skipped', reason: x.channels.line }); continue; }
      if (dry) { results.push({ personnel_id: pid, status: 'dry_run', text: x.channels.text ? 'would send' : null, email: x.channels.email ? 'would send' : null, stage: x.stage }); continue; }

      const p = x.person, a = x.assignment, name = [p.first_name, p.last_name].filter(Boolean).join(' ');
      const edited = g.text.trim() !== x.text.trim();
      const out: Row = { personnel_id: pid, stage: x.stage, text: null, email: null };
      const record = async (m: Row) => {
        const r = await db.from('worker_messages').insert({ personnel_id: pid, location_id: pl.loc.id, checkin_id: x.checkin?.id ?? null, kind: `next_step_${x.stage}`, ...m });
        if (r.error) console.error('[next-step] message log failed:', r.error.message);
      };
      const phone = toE164(p.phone), email = isNoEmail(p.email) ? null : String(p.email);

      if (sink) {
        if (x.channels.text) { out.text = 'skipped'; await record({ channel: 'sms', to_hint: hint(phone!), body: redactLink(g.text), status: 'skipped', error: 'test sink: not sent' }); }
        if (x.channels.email) { out.email = 'skipped'; await record({ channel: 'email', to_hint: mailHint(email!), subject: x.stage === 'onboarding' ? 'onboarding_link' : 'booked', body: '(email wording from Settings → Emails)', status: 'skipped', error: 'test sink: not sent' }); }
      } else {
        // 1) The personal link, through the mechanism that already owns it.
        let link: string | null = null, emailDone = false, confirmHash: string | null = null;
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
          link = `${siteUrl()}/arrive/${token}`;
          const reportAt = x.reportAt != null ? new Date(x.reportAt).toISOString() : null;
          const row = { location_assignment_id: a.id, location_id: pl.loc.id, personnel_id: pid, token_hash: confirmHash, report_at: reportAt,
            expires_at: confirmationExpiry(now, { demobeDate: pl.loc.demobe_date, reportAt }), sent_at: nowIso, sent_by: staff.id, updated_at: nowIso };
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
        if (!link) { results.push({ ...out, status: out.email === 'sent' ? 'sent' : 'failed', reason: out.email === 'sent' ? 'Email sent; the text link could not be made' : 'Their link could not be made. Nothing was sent.' }); if (out.email !== 'sent') continue; }

        // 2) The text, exactly as staff left it, from the company number.
        if (link && x.channels.text && phone) {
          const s = await sendText(phone, fillLink(g.text, link));
          out.text = s.ok ? 'sent' : 'failed';
          await record({ channel: 'sms', to_hint: hint(phone), body: redactLink(g.text), status: out.text, provider_id: s.sid, error: s.error });
          if (p.applicant_id) {
            const l = await db.from('applicant_messages').insert({ applicant_id: p.applicant_id, channel: 'sms', body: redactLink(g.text), status: out.text, error: s.error, twilio_sid: s.sid, created_by: staff.id });
            if (l.error) console.error('[next-step] applicant log failed', l.error.message);
          }
        }
        // 3) The email for a booking (the onboarding email went out above).
        if (link && x.channels.email && email && !emailDone && x.stage === 'arrival' && x.reportAt != null && x.deadlineAt != null) {
          const s = await sendTemplateEmail(db, 'booked', x.lang, email, { first_name: p.first_name, site: pl.loc.name, city_state: pl.city, address: '', position: a.role_label ?? '', // no street address in any message
            report_time: whenLabel(x.reportAt, pl.zone, x.lang), deadline: whenLabel(x.deadlineAt, pl.zone, x.lang), link });
          out.email = s.ok ? 'sent' : 'failed';
          await record({ channel: 'email', to_hint: mailHint(email), subject: s.subject, body: s.text.replace(link, '(private link omitted)'), status: out.email, provider_id: s.id, error: s.error });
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
        user_id: staff.id, user_email: staff.email || 'unknown', action_type: 'assignment_next_step_sent', resource_type: 'personnel', resource_id: pid,
        changes_before: {}, changes_after: { stage: x.stage, text: out.text, email: out.email },
        metadata: { personnel_name: name, location_id: pl.loc.id, location_name: pl.loc.name, location_assignment_id: a.id, language: x.lang, wording_edited: edited, test_sink: sink }, success: ok,
      });
      if (log.error) console.error('[next-step] audit failed:', log.error.message);
      if (!results.some((r) => r.personnel_id === pid)) results.push({ ...out, status: ok ? (sink ? 'sink' : 'sent') : 'failed', reason: ok ? undefined : 'The message could not be sent' });
    }
    return json({ results });
  } catch (e) {
    console.error('[next-step] failed:', (e as Error).message);
    return json({ error: 'Could not prepare the message. Nothing was sent.' }, 500);
  }
}
