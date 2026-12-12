// First-day check-in runner: creates each booked person's check-in, sends the due message (short text, email and
// an in-app notice), and at the deadline either unassigns them from the project (only when a message was confirmed
// delivered) or puts them on the staff call list. Runs from the 10-minute reminder job for sites with check-in on.
// `dry` changes nothing. `sink` (test sites only) records every step and message but never contacts anyone.
import { shiftAt, workerShift } from './rosterRules.ts';
import { locationZone, dayLabel, zoneLabel } from './locationTime.ts';
import { checkinTimeline, nextCheckinStep, inQuietHours, retimeCheckin, type CheckinHours, type Step } from './checkin.ts';
import { renderShortText, type TextKey, type TextLang } from './shortTexts.ts';
import { sendText, toE164, siteUrl } from './twilioSend.ts';
import { sendTemplateEmail, personLanguage } from './emailSend.ts';
import { confirmationExpiry } from './assignmentConfirm.ts';
import { sha256Hex } from './applyShortcuts.ts';
import { isNoEmail } from './noEmail.ts';
import type { EmailKey } from './emailTemplates.ts';
import { noticeBlocked, NOTICE_SKIP } from './noticeGate.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
export const TEST_SITE_PREFIX = 'ZZ TEST';
export type RunOptions = { now: number; dry: boolean; sink?: boolean; sinkDelivered?: boolean; locationId?: string };
type Action = { location: string; person: string; step: string; channels: string[]; text?: string; note?: string };

const enc = new TextEncoder();
/** The personal /confirm link token for an assignment: derived from a server-only secret, so every message carries the same link. */
export async function confirmToken(assignmentId: string, secret = Deno.env.get('LINK_TOKEN_SECRET') ?? ''): Promise<string | null> {
  if (!secret) return null;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`confirm:v1:${assignmentId}`)));
  return btoa(String.fromCharCode(...mac.slice(0, 24))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const hhmm = (t: string) => t.slice(0, 5).replace(':', '');
const tzShort = (zone: string, at: number) => new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(at)).find((p) => p.type === 'timeZoneName')?.value ?? '';
const localTime = (at: number, zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at)).replace(':', '');
const shortName = (p: { first_name?: string | null; last_name?: string | null }) => `${p.first_name ?? ''} ${(p.last_name ?? '').slice(0, 1)}.`.trim();
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function runCheckins(db: Db, o: RunOptions) {
  const write = !o.dry, contact = !o.dry && !o.sink;
  const nowIso = new Date(o.now).toISOString();
  const actions: Action[] = [];
  const totals = { sites: 0, created: 0, messages: 0, checked: 0, unassigned: 0, call_list: 0, deferred_quiet: 0, exempt: 0 };
  let q = db.from('project_locations').select('id,project_id,name,address,city,state,zip,timezone,status,mobe_date,demobe_date,day_shift_start,night_shift_start,checkin_enabled,checkin_open_hours,checkin_remind_hours,checkin_final_hours,checkin_deadline_hours').eq('checkin_enabled', true).eq('status', 'active');
  if (o.locationId) q = q.eq('id', o.locationId);
  const locations = must(await q) as Record<string, any>[];
  const staff = locations.length ? must(await db.from('user_roles').select('user_id').in('role', ['admin', 'manager'])) as { user_id: string }[] : [];
  const staffIds = [...new Set(staff.map((r) => r.user_id))];

  for (const l of locations) {
    if (o.sink && !String(l.name).startsWith(TEST_SITE_PREFIX)) throw new Error('Test runs are only allowed on a test site');
    // A test site is never processed by the real job: its made-up people must not be texted or emailed.
    if (!o.sink && String(l.name).startsWith(TEST_SITE_PREFIX)) continue;
    totals.sites++;
    const project = must(await db.from('projects').select('name,day_shift_start,night_shift_start').eq('id', l.project_id).maybeSingle()) as Record<string, any> | null;
    const zone = locationZone(l, project ?? {});
    const dayStart = l.day_shift_start || project?.day_shift_start || '06:00', nightStart = l.night_shift_start || project?.night_shift_start || '18:00';
    const hours: CheckinHours = { open: l.checkin_open_hours, remind: l.checkin_remind_hours, final: l.checkin_final_hours, deadline: l.checkin_deadline_hours };
    const assignments = must(await db.from('location_assignments').select('id,personnel_id,assigned_at,shift_choice,report_date,status,role_label').eq('location_id', l.id).in('status', ['active', 'pending']).or(`unassigned_at.is.null,unassigned_at.gt.${nowIso}`)) as Record<string, any>[];
    if (!assignments.length) continue;
    const ids = assignments.map((a) => a.personnel_id);
    // Agency and customer personnel: only while on this site's roster (same rule in every sender).
    const offRoster = await noticeBlocked(db, ids, { locationId: l.id });
    const people = must(await db.from('personnel').select('id,first_name,last_name,phone,email,applicant_id,worker_text_exempt,sms_opted_out').in('id', ids)) as Record<string, any>[];
    const rows = must(await db.from('assignment_checkins').select('*').in('location_assignment_id', assignments.map((a) => a.id))) as Record<string, any>[];
    const worked = new Set((must(await db.from('personnel_location_trail').select('personnel_id').eq('location_id', l.id).in('personnel_id', ids)) as { personnel_id: string }[]).map((t) => t.personnel_id));
    const quiet = inQuietHours(o.now, zone);
    const where = [l.city, l.state].filter(Boolean).join(', ');

    for (const a of assignments) {
      const p = people.find((x) => x.id === a.personnel_id);
      if (!p) continue;
      if (p.worker_text_exempt || offRoster.has(p.id)) { totals.exempt++; continue; }
      const startDate: string | null = a.report_date ?? l.mobe_date;
      if (!startDate) continue;
      const myStart = (workerShift(a.shift_choice) === 'night' ? nightStart : dayStart).slice(0, 5);
      const startAt = shiftAt(startDate, myStart, zone);
      const who = shortName(p);
      let row = rows.find((r) => r.location_assignment_id === a.id && r.start_date === startDate);
      let moved = false;
      // Staff changed this person's shift (or the site's shift times moved): the open check-in follows the new start on this run.
      const retimed = row ? retimeCheckin(row as { status: string; start_at: string }, startAt, o.now, hours) : null;
      if (row && retimed) {
        if (write && row.id) must(await db.from('assignment_checkins').update({ ...retimed, updated_at: nowIso }).eq('id', row.id));
        Object.assign(row, retimed);
        actions.push({ location: l.name, person: who, step: 'shift changed: check-in re-timed', channels: [] });
      }

      if (!row) {
        if (worked.has(p.id)) continue; // already worked here: not a first day
        const open = rows.filter((r) => r.location_assignment_id === a.id && ['booked', 'checked_in', 'kept'].includes(r.status) && Date.parse(r.start_at) > o.now);
        if (open.length) {
          moved = true; // the start date changed: the old check-in is closed and the person re-confirms
          if (write) must(await db.from('assignment_checkins').update({ status: 'cancelled', updated_at: nowIso }).in('id', open.map((r) => r.id)));
        }
        const t = checkinTimeline(startAt, o.now, hours);
        const draft = {
          location_assignment_id: a.id, location_id: l.id, personnel_id: p.id, start_date: startDate, start_at: new Date(startAt).toISOString(),
          status: t.required ? 'booked' : 'not_required', opens_at: new Date(t.opensAt).toISOString(), remind_at: t.remindAt ? new Date(t.remindAt).toISOString() : null,
          final_at: t.finalAt ? new Date(t.finalAt).toISOString() : null, deadline_at: new Date(t.deadlineAt).toISOString(), late_add: t.lateAdd,
        };
        totals.created++;
        if (write) { row = must(await db.from('assignment_checkins').insert(draft).select('*').single()); rows.push(row!); }
        else row = { id: null, ...draft, open_sent_at: null, reminder_sent_at: null, final_sent_at: null, delivered_at: null, call_list_at: null };
        actions.push({ location: l.name, person: who, step: t.required ? (moved ? 'date moved: re-confirm' : t.lateAdd ? 'booked (last-minute)' : 'booked') : 'no check-in needed', channels: [] });
        // Booked ahead of the check-in window (or moved): tell them now. Inside the window the check-in message below says it all.
        if (t.required && (moved || o.now < t.opensAt)) await notify(moved ? 'moved' : 'booked', moved ? 'checkin_open' : 'booked', moved ? 'Start date moved' : "You're booked");
      }
      if (!row || row.status !== 'booked') continue;
      totals.checked++;

      // At the deadline, look up whether any message was confirmed delivered before deciding.
      if (o.now >= Date.parse(row.deadline_at) && !row.delivered_at) {
        const delivered = o.sink ? o.sinkDelivered === true : contact && row.id ? await refreshDelivery(db, row.id) : false;
        if (delivered) { row.delivered_at = nowIso; if (write && row.id) must(await db.from('assignment_checkins').update({ delivered_at: nowIso, updated_at: nowIso }).eq('id', row.id)); }
      }
      const step: Step = nextCheckinStep({
        status: row.status, opensAt: Date.parse(row.opens_at), remindAt: row.remind_at ? Date.parse(row.remind_at) : null, finalAt: row.final_at ? Date.parse(row.final_at) : null,
        deadlineAt: Date.parse(row.deadline_at), openSent: !!row.open_sent_at, reminderSent: !!row.reminder_sent_at, finalSent: !!row.final_sent_at, delivered: !!row.delivered_at, callListed: !!row.call_list_at,
      }, o.now);
      if (!step) continue;

      if (step === 'open' || step === 'reminder' || step === 'final') {
        // Quiet hours: wait for morning unless the deadline would pass first (then email and in-app only).
        if (quiet && Date.parse(row.deadline_at) - o.now > 10 * 3600_000) { totals.deferred_quiet++; actions.push({ location: l.name, person: who, step: `${step} (waiting: quiet hours)`, channels: [] }); continue; }
        const sent = await notify(step === 'final' ? 'last_call' : 'checkin_open', step === 'final' ? 'checkin_last_call' : 'checkin_open', step === 'final' ? 'Last call to check in' : 'Check in for your first day');
        const col = step === 'open' ? 'open_sent_at' : step === 'reminder' ? 'reminder_sent_at' : 'final_sent_at';
        // A later step covers the earlier ones, so they are never sent late.
        const patch: Record<string, unknown> = { [col]: nowIso, updated_at: nowIso };
        if (step !== 'open' && !row.open_sent_at) patch.open_sent_at = nowIso;
        if (step === 'final' && !row.reminder_sent_at && row.remind_at) patch.reminder_sent_at = nowIso;
        if (!sent.reachable && !row.call_list_at) { patch.call_list_at = nowIso; totals.call_list++; await alertStaff(`Call to confirm: ${fullName()}`, `${fullName()} has no working text or email for the ${l.name} check-in. Call them, then mark "Confirmed by phone".`, `checkin_call_${row.id}`); }
        if (write && row.id) must(await db.from('assignment_checkins').update(patch).eq('id', row.id));
        Object.assign(row, patch);
        continue;
      }
      if (step === 'call_list') {
        totals.call_list++;
        actions.push({ location: l.name, person: who, step: 'deadline passed, nothing confirmed delivered: staff call list (not unassigned)', channels: [] });
        if (write && row.id) must(await db.from('assignment_checkins').update({ call_list_at: nowIso, updated_at: nowIso }).eq('id', row.id));
        row.call_list_at = nowIso;
        await alertStaff(`Call to confirm: ${fullName()}`, `${fullName()} did not check in for ${l.name} and no message was confirmed delivered, so they were not unassigned. Call them, then mark "Confirmed by phone".`, `checkin_call_${row.id}`);
        continue;
      }
      // unassign: "unassigned from project", history kept, audited, undoable by a manager for 2 hours.
      totals.unassigned++;
      if (write && row.id) {
        const u = must(await db.from('location_assignments').update({ status: 'unassigned', unassigned_at: nowIso }).eq('id', a.id).in('status', ['active', 'pending']).select('id')) as unknown[];
        if (!u.length) continue;
        must(await db.from('assignment_checkins').update({ status: 'unassigned_no_checkin', unassigned_at: nowIso, prior_assigned_status: a.status, updated_at: nowIso }).eq('id', row.id));
        const log = await db.from('audit_logs').insert({
          user_email: 'system', action_type: 'checkin_unassigned_no_checkin', resource_type: 'personnel', resource_id: p.id,
          changes_before: { location_assignment_id: a.id, status: a.status }, changes_after: { location_assignment_id: a.id, status: 'unassigned', unassigned_at: nowIso },
          metadata: { personnel_name: fullName(), location_id: l.id, location_name: l.name, checkin_id: row.id, start_date: startDate, deadline_at: row.deadline_at }, success: true,
        });
        if (log.error) console.error('[checkin] audit failed:', log.error.message);
      }
      row.status = 'unassigned_no_checkin';
      await notify('unassigned', 'unassigned_notice', 'You were unassigned from the project');
      await alertStaff(`Unassigned from project (no check-in): ${fullName()}`, `${fullName()} did not check in for ${l.name} by the deadline and was unassigned from the project. "Keep anyway" undoes this for 2 hours.`, `checkin_unassigned_${row.id}`);

      function fullName() { return [p!.first_name, p!.last_name].filter(Boolean).join(' '); }
      async function alertStaff(title: string, message: string, groupKey: string) {
        if (!contact || !staffIds.length) return; // a test run never puts notices in real staff bells
        const n = await db.from('admin_notifications').insert(staffIds.map((user_id) => ({ user_id, title, message, notification_type: 'checkin', is_read: false, priority: 'high', link_url: `/projects/${l.project_id}/locations/${l.id}?tab=crew`, related_id: row!.id, group_key: groupKey })));
        if (n.error) console.error('[checkin] staff alert failed:', n.error.message);
      }
      /** One event to the worker: short text (unless quiet hours, opted out or no phone), email and an in-app notice. */
      async function notify(textKey: TextKey, emailKey: EmailKey, title: string): Promise<{ reachable: boolean }> {
        // After being unassigned from the project, agency and customer personnel get nothing, not even this notice.
        if (textKey === 'unassigned' && (await noticeBlocked(db, [p!.id], { locationId: l.id })).size) return { reachable: false };
        const lang: TextLang = contact || o.sink ? await personLanguage(db, { personnelId: p!.id }) : 'en';
        const token = await confirmToken(a.id);
        const link = token ? `${siteUrl()}/confirm/${token}` : `${siteUrl()}/work`;
        const deadlineAt = Date.parse(row!.deadline_at);
        const vars = { site_short: l.name, day: dayLabel(startAt, zone).split(' ')[0], date: dayLabel(startAt, zone).split(' ').slice(1).join(' '), time: hhmm(myStart), tz: tzShort(zone, startAt),
          deadline: `${dayLabel(deadlineAt, zone).split(' ')[0]} ${localTime(deadlineAt, zone)} ${tzShort(zone, deadlineAt)}`, link };
        const text = renderShortText(textKey, lang, vars);
        const reportTime = `${dayLabel(startAt, zone)}, ${hhmm(myStart)} ${zoneLabel(zone, startAt)}`, deadlineText = `${dayLabel(deadlineAt, zone)}, ${localTime(deadlineAt, zone)} ${zoneLabel(zone, deadlineAt)}`;
        const phone = toE164(p!.phone), email = p!.email && !isNoEmail(p!.email) ? String(p!.email) : null;
        const blocked = phone ? (o.dry ? !!p!.sms_opted_out : must(await db.rpc('sms_blocked_for', { p_type: 'personnel', p_id: p!.id, p_phone: p!.phone })) === true) : true;
        const channels: string[] = [];
        const record = async (m: Record<string, unknown>) => { if (write) { const r = await db.from('worker_messages').insert({ personnel_id: p!.id, location_id: l.id, checkin_id: row!.id, kind: textKey, ...m }); if (r.error) console.error('[checkin] message log failed:', r.error.message); } };
        if (write && token && row!.id) {
          // The link works once its hash is on the assignment's confirmation record.
          const hash = await sha256Hex(token), expires_at = confirmationExpiry(o.now, { demobeDate: l.demobe_date, reportAt: new Date(startAt).toISOString() });
          const up = await db.from('assignment_confirmations').upsert({ location_assignment_id: a.id, location_id: l.id, personnel_id: p!.id, token_hash: hash, report_at: new Date(startAt).toISOString(), expires_at, updated_at: nowIso }, { onConflict: 'location_assignment_id' });
          if (up.error) console.error('[checkin] link record failed:', up.error.message);
        }
        if (phone && !blocked && !quiet && text.ok) {
          channels.push('text'); totals.messages++;
          if (contact) { const s = await sendText(phone, text.text); await record({ channel: 'sms', to_hint: `•••-${phone.slice(-4)}`, body: text.text, status: s.ok ? 'sent' : 'failed', provider_id: s.sid, error: s.error }); }
          else await record({ channel: 'sms', to_hint: `•••-${phone.slice(-4)}`, body: text.text, status: 'skipped', error: 'test sink: not sent' });
        }
        if (email) {
          channels.push('email'); totals.messages++;
          // No street address in any message: the email carries a "Get directions" button to the person's own arrival link.
          const evars = { first_name: p!.first_name, site: l.name, city_state: where, address: '', directions_link: token ? `${siteUrl()}/arrive/${token}` : '', position: a.role_label ?? '', report_time: reportTime, deadline: deadlineText, link };
          if (contact) { const s = await sendTemplateEmail(db, emailKey, lang, email, evars); await record({ channel: 'email', to_hint: `${email.slice(0, 1)}•••@${email.split('@')[1]}`, subject: s.subject, body: s.text, status: s.ok ? 'sent' : 'failed', provider_id: s.id, error: s.error }); }
          else await record({ channel: 'email', to_hint: `${email.slice(0, 1)}•••@${email.split('@')[1]}`, subject: title, body: `(${emailKey})`, status: 'skipped', error: 'test sink: not sent' });
        }
        channels.push('in-app');
        if (write) {
          const body = `${l.name}${where ? `, ${where}` : ''}\n${a.role_label ? `Position: ${a.role_label}\n` : ''}Start: ${reportTime}\nCheck in by: ${deadlineText}`;
          const n = await db.from('personnel_notifications').insert({ personnel_id: p!.id, title, message: body, notification_type: 'checkin', metadata: { kind: textKey, link, location_id: l.id, checkin_id: row!.id, start_at: row!.start_at, deadline_at: row!.deadline_at, test: !!o.sink } });
          if (n.error) console.error('[checkin] in-app notice failed:', n.error.message);
          await record({ channel: 'inapp', body, status: 'delivered' });
        }
        actions.push({ location: l.name, person: who, step: textKey, channels, text: text.text, note: !phone ? 'no phone' : blocked ? 'texts off (STOP)' : quiet ? 'quiet hours: no text' : undefined });
        return { reachable: (!!phone && !blocked) || !!email };
      }
    }
  }
  return { ...totals, actions };
}

/** Asks the text and email providers whether any of this check-in's messages reached the person. */
async function refreshDelivery(db: Db, checkinId: string): Promise<boolean> {
  const msgs = must(await db.from('worker_messages').select('id,channel,status,provider_id').eq('checkin_id', checkinId).in('channel', ['sms', 'email'])) as Record<string, any>[];
  if (msgs.some((m) => m.status === 'delivered')) return true;
  let any = false;
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), tok = Deno.env.get('TWILIO_AUTH_TOKEN'), resend = Deno.env.get('RESEND_API_KEY');
  for (const m of msgs.filter((x) => x.status === 'sent' && x.provider_id)) {
    try {
      let status: string | null = null;
      if (m.channel === 'sms' && sid && tok) {
        const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages/${encodeURIComponent(m.provider_id)}.json`, { headers: { Authorization: `Basic ${btoa(`${sid}:${tok}`)}` } });
        if (r.ok) { const s = (await r.json())?.status; status = s === 'delivered' ? 'delivered' : s === 'undelivered' || s === 'failed' ? 'failed' : null; } else await r.text();
      } else if (m.channel === 'email' && resend) {
        const r = await fetch(`https://api.resend.com/emails/${encodeURIComponent(m.provider_id)}`, { headers: { Authorization: `Bearer ${resend}` } });
        if (r.ok) { const e = (await r.json())?.last_event; status = e === 'delivered' || e === 'opened' || e === 'clicked' ? 'delivered' : e === 'bounced' ? 'bounced' : null; } else await r.text();
      }
      if (status) { await db.from('worker_messages').update({ status, status_at: new Date().toISOString() }).eq('id', m.id); if (status === 'delivered') any = true; }
    } catch (e) { console.error('[checkin] delivery lookup failed:', (e as Error).message); }
  }
  return any;
}
