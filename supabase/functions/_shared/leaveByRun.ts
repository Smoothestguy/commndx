// Leave-by reminder, part of first-day check-in (same per-site switch, off by default). For each active person on
// a site with check-in on: leave-by = report time - commute - 15 minutes, where the commute is the one saved from
// their last trip or, before any trip, an estimate from their home to the site (straight line x 1.3 at 45 mph).
// From 15 minutes before leave-by, if they have not tapped "Start route": ONE short text (email when a text is not
// allowed: quiet hours, STOP, no phone), at most once per shift. Quiet hours hold the text unless the site switch
// `leave_by_quiet_text` or the person's `quiet_text_override` is on (rules in `quietTextChoice`). After leave-by + 15 minutes the roster shows
// "Not left yet" for staff to call; nothing more is sent. `dry` changes nothing. `sink` (test sites only) records
// every step and message but never contacts anyone.
import { shiftAt, workerShift, workerTextGate } from './rosterRules.ts';
import { locationZone, dayLabel, zoneLabel } from './locationTime.ts';
import { addDay, dayAt } from './reconciliation.ts';
import { inQuietHours, quietTextChoice } from './checkin.ts';
import { renderShortText, type TextLang } from './shortTexts.ts';
import { sendText, toE164, siteUrl } from './twilioSend.ts';
import { sendTemplateEmail, personLanguage } from './emailSend.ts';
import { confirmationExpiry } from './assignmentConfirm.ts';
import { sha256Hex } from './applyShortcuts.ts';
import { isNoEmail } from './noEmail.ts';
import { estimateCommute, leaveByAt, leaveReminderDue, REMIND_BEFORE_MIN, NOT_LEFT_AFTER_MIN } from './arrival.ts';
import { confirmToken, TEST_SITE_PREFIX, type RunOptions } from './checkinRun.ts';
import { noticeBlocked, NOTICE_SKIP } from './noticeGate.ts';

// deno-lint-ignore no-explicit-any
type Db = any; type Row = Record<string, any>;
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
const hhmm = (t: string) => t.slice(0, 5).replace(':', '');

export async function runLeaveBy(db: Db, o: RunOptions) {
  const write = !o.dry, contact = !o.dry && !o.sink;
  const nowIso = new Date(o.now).toISOString();
  const actions: { location: string; person: string; step: string; channel?: string; text?: string; leave_by?: string; commute_min?: number; note?: string }[] = [];
  const totals = { sites: 0, people: 0, reminders: 0, no_commute: 0, held: 0, quiet_texts: 0, quiet_waiting: 0 };
  let q = db.from('project_locations').select('id,project_id,name,city,state,timezone,status,mobe_date,demobe_date,day_shift_start,night_shift_start,lat,lng,leave_by_quiet_text').eq('checkin_enabled', true).eq('status', 'active');
  if (o.locationId) q = q.eq('id', o.locationId);
  for (const l of must(await q) as Row[]) {
    const test = String(l.name).startsWith(TEST_SITE_PREFIX);
    if (o.sink && !test) throw new Error('Test runs are only allowed on a test site');
    if (!o.sink && test) continue; // made-up people are never texted or emailed
    totals.sites++;
    const project = must(await db.from('projects').select('name,day_shift_start,night_shift_start').eq('id', l.project_id).maybeSingle()) as Row | null;
    const zone = locationZone(l, project ?? {});
    const dayStart = l.day_shift_start || project?.day_shift_start || '06:00', nightStart = l.night_shift_start || project?.night_shift_start || '18:00';
    const today = dayAt(nowIso, zone), tomorrow = addDay(today);
    const assignments = must(await db.from('location_assignments').select('id,personnel_id,assigned_at,shift_choice,report_date,status,commute_minutes,commute_updated_at,quiet_text_override').eq('location_id', l.id).eq('status', 'active').or(`unassigned_at.is.null,unassigned_at.gt.${nowIso}`)) as Row[];
    if (!assignments.length) continue;
    const ids = [...new Set(assignments.map((a) => a.personnel_id))];
    const offRoster = await noticeBlocked(db, ids, { locationId: l.id });
    const people = must(await db.from('personnel').select('id,first_name,last_name,phone,email,worker_text_exempt,sms_opted_out,email_bounced_at,home_lat,home_lng').in('id', ids)) as Row[];
    const prefs = must(await db.from('personnel_notification_preferences').select('personnel_id,email_notifications,assignment_notifications').in('personnel_id', ids)) as Row[];
    const checkins = must(await db.from('assignment_checkins').select('location_assignment_id,start_date,status,checked_in_via').in('location_assignment_id', assignments.map((a) => a.id))) as Row[];
    const trips = must(await db.from('assignment_arrivals').select('id,location_assignment_id,work_date,departed_at,arrived_at,leave_by_at,leave_reminder_sent_at').in('location_assignment_id', assignments.map((a) => a.id)).in('work_date', [today, tomorrow])) as Row[];
    // The saved commute may sit on an earlier roster entry of the same person at this site.
    const earlier = must(await db.from('location_assignments').select('personnel_id,commute_minutes,commute_updated_at').eq('location_id', l.id).in('personnel_id', ids).not('commute_minutes', 'is', null).order('commute_updated_at', { ascending: false })) as Row[];
    const quiet = inQuietHours(o.now, zone);

    for (const a of assignments) {
      const p = people.find((x) => x.id === a.personnel_id);
      if (!p || p.worker_text_exempt || offRoster.has(p.id)) continue;
      const myStart = String(workerShift(a.shift_choice) === 'night' ? nightStart : dayStart).slice(0, 5);
      // The next shift start that has not passed (today's, else tomorrow's).
      const day = shiftAt(today, myStart, zone) > o.now ? today : tomorrow;
      const reportAt = shiftAt(day, myStart, zone);
      const startDate: string | null = a.report_date ?? l.mobe_date;
      if ((startDate && day < startDate) || (l.demobe_date && day > l.demobe_date)) continue;
      // Day one on a check-in site: only people who checked in are reminded.
      const ck = checkins.find((c) => c.location_assignment_id === a.id && c.start_date === day);
      if (ck && !['checked_in', 'kept', 'not_required'].includes(ck.status)) continue;
      totals.people++;
      const who = `${p.first_name ?? ''} ${(p.last_name ?? '').slice(0, 1)}.`.trim();
      const est = estimateCommute({ saved: earlier.find((e) => e.personnel_id === p.id)?.commute_minutes ?? null, home: { lat: p.home_lat, lng: p.home_lng }, site: l });
      if (!est) { totals.no_commute++; continue; } // no saved commute and no home location: no leave-by time
      const leaveBy = leaveByAt(reportAt, est.minutes);
      if (o.now < leaveBy - REMIND_BEFORE_MIN * 60_000 || o.now >= reportAt) continue;
      let trip = trips.find((t) => t.location_assignment_id === a.id && t.work_date === day) ?? null;
      const leaveIso = new Date(leaveBy).toISOString();
      if (write && (!trip || trip.leave_by_at !== leaveIso)) {
        // The roster reads the leave-by time from the trip ("Not left yet" 15 minutes after it).
        trip = must(await db.from('assignment_arrivals').upsert({ location_assignment_id: a.id, location_id: l.id, personnel_id: p.id, work_date: day, report_at: new Date(reportAt).toISOString(), leave_by_at: leaveIso, updated_at: nowIso }, { onConflict: 'location_assignment_id,work_date' }).select('id,location_assignment_id,work_date,departed_at,arrived_at,leave_by_at,leave_reminder_sent_at').single()) as Row;
      }
      if (!leaveReminderDue({ leaveBy, reportAt, departed: !!trip?.departed_at, arrived: !!trip?.arrived_at, sent: !!trip?.leave_reminder_sent_at }, o.now)) continue;
      const gate = workerTextGate({ kind: 'leave_by', day, now: o.now, zone, assignedAt: a.assigned_at, startDate, shift: a.shift_choice, dayStart, nightStart });
      const base = { location: l.name, person: who, leave_by: leaveIso, commute_min: est.minutes };
      if (!gate.send) { totals.held++; actions.push({ ...base, step: 'not reminded', note: gate.reason }); continue; }

      // Quiet hours: the text is held (email instead) unless the site or this person is switched on for it.
      const pressedComing = checkins.some((c) => c.location_assignment_id === a.id && c.status === 'checked_in' && c.checked_in_via === 'link');
      const quietRule = quiet ? quietTextChoice({ siteOn: l.leave_by_quiet_text === true, personOn: a.quiet_text_override === true, pressedComing, now: o.now, reportAt, windowEnd: Math.min(leaveBy + NOT_LEFT_AFTER_MIN * 60_000, reportAt), zone }) : null;
      if (quietRule?.choice === 'wait') { totals.quiet_waiting++; actions.push({ ...base, step: 'waiting', note: quietRule.reason }); continue; }
      const quietHold = quietRule != null && quietRule.choice !== 'text';

      const lang: TextLang = contact || o.sink ? await personLanguage(db, { personnelId: p.id }) : 'en';
      const token = await confirmToken(a.id);
      if (!token) { actions.push({ ...base, step: 'not reminded', note: 'link unavailable' }); continue; }
      const link = `${siteUrl()}/arrive/${token}`;
      if (write) {
        // The link works once its hash is on the assignment's confirmation record; an existing record is left alone.
        const hash = await sha256Hex(token);
        const have = must(await db.from('assignment_confirmations').select('id,token_hash').eq('location_assignment_id', a.id).maybeSingle()) as Row | null;
        if (!have) must(await db.from('assignment_confirmations').insert({ location_assignment_id: a.id, location_id: l.id, personnel_id: p.id, token_hash: hash, report_at: new Date(reportAt).toISOString(), expires_at: confirmationExpiry(o.now, { demobeDate: l.demobe_date, reportAt: new Date(reportAt).toISOString() }) }));
        else if (have.token_hash !== hash) { actions.push({ ...base, step: 'not reminded', note: 'their link was replaced by staff' }); continue; }
      }
      const pref = prefs.find((x) => x.personnel_id === p.id);
      const phone = toE164(p.phone), email = p.email && !isNoEmail(p.email) && !p.email_bounced_at && pref?.email_notifications !== false ? String(p.email) : null;
      const allOff = pref?.assignment_notifications === false;
      const blocked = phone ? (o.dry ? !!p.sms_opted_out : must(await db.rpc('sms_blocked_for', { p_type: 'personnel', p_id: p.id, p_phone: p.phone })) === true) : true;
      const text = renderShortText('leave_by', lang, { site_short: l.name, link });
      // One message: a text when it is allowed, otherwise an email.
      const channel = allOff ? null : phone && !blocked && !quietHold && text.ok ? 'sms' : email ? 'email' : null;
      const note = allOff ? 'assignment messages switched off' : channel === 'sms' ? (quietRule ? quietRule.reason : undefined) : !phone ? 'no phone' : blocked ? 'texts off (STOP)' : quietHold ? quietRule!.reason : undefined;
      const record = async (m: Row) => { if (write) { const r = await db.from('worker_messages').insert({ personnel_id: p.id, location_id: l.id, kind: 'leave_by', ...m }); if (r.error) console.error('[leave-by] message log failed:', r.error.message); } };
      if (channel === 'sms') {
        if (contact) { const s = await sendText(phone!, text.text); await record({ channel: 'sms', to_hint: `•••-${phone!.slice(-4)}`, body: text.text, status: s.ok ? 'sent' : 'failed', provider_id: s.sid, error: s.error }); }
        else await record({ channel: 'sms', to_hint: `•••-${phone!.slice(-4)}`, body: text.text, status: 'skipped', error: 'test sink: not sent' });
      } else if (channel === 'email') {
        const vars = { first_name: p.first_name, site: l.name, city_state: [l.city, l.state].filter(Boolean).join(', '), report_time: `${dayLabel(reportAt, zone)}, ${hhmm(myStart)} ${zoneLabel(zone, reportAt)}`, link };
        const hint = `${email!.slice(0, 1)}•••@${email!.split('@')[1]}`;
        if (contact) { const s = await sendTemplateEmail(db, 'leave_by', lang, email!, vars); await record({ channel: 'email', to_hint: hint, subject: s.subject, body: s.text, status: s.ok ? 'sent' : 'failed', provider_id: s.id, error: s.error }); }
        else await record({ channel: 'email', to_hint: hint, subject: 'Time to head out', body: '(leave_by)', status: 'skipped', error: 'test sink: not sent' });
      }
      // Sent or not reachable, this shift's one reminder is used up.
      if (write && trip?.id) must(await db.from('assignment_arrivals').update({ leave_reminder_sent_at: nowIso, updated_at: nowIso }).eq('id', trip.id));
      if (channel) totals.reminders++;
      if (channel === 'sms' && quietRule) totals.quiet_texts++;
      actions.push({ ...base, step: channel ? 'leave-by reminder' : 'not reachable: no text or email allowed', channel: channel ?? undefined, text: channel === 'sms' ? text.text : undefined, note });
    }
  }
  return { ...totals, actions };
}
