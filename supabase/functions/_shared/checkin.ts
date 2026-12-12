// First-day check-in rules (no I/O). Times are epoch milliseconds; "zone" is the site's time zone.
// Timeline before the person's first shift: opens, reminder, final warning, deadline. Missing the deadline
// means "unassigned from project" (never "released"), and only when a check-in message was confirmed delivered.
export type CheckinHours = { open: number; remind: number; final: number; deadline: number };
export const CHECKIN_DEFAULTS: CheckinHours = { open: 48, remind: 24, final: 14, deadline: 12 };
export const KEEP_ANYWAY_MS = 2 * 3600_000;
const H = 3600_000;

export type Timeline = { required: boolean; lateAdd: boolean; opensAt: number; remindAt: number | null; finalAt: number | null; deadlineAt: number };

/** `addedAt` is when the person was booked (or when check-in was switched on for them). */
export function checkinTimeline(startAt: number, addedAt: number, h: CheckinHours = CHECKIN_DEFAULTS): Timeline {
  // Same-day fill after the shift started: no check-in.
  if (addedAt >= startAt) return { required: false, lateAdd: true, opensAt: addedAt, remindAt: null, finalAt: null, deadlineAt: addedAt };
  const deadline = startAt - h.deadline * H;
  if (addedAt >= deadline) {
    // Last-minute add (inside the deadline): due within 2 hours or 1 hour before start, whichever is sooner.
    const due = Math.min(addedAt + 2 * H, startAt - H);
    if (due <= addedAt) return { required: false, lateAdd: true, opensAt: addedAt, remindAt: null, finalAt: null, deadlineAt: addedAt };
    return { required: true, lateAdd: true, opensAt: addedAt, remindAt: null, finalAt: null, deadlineAt: due };
  }
  const later = (t: number) => (t > addedAt ? t : null); // a step already past when they were booked is skipped
  return { required: true, lateAdd: false, opensAt: Math.max(startAt - h.open * H, addedAt), remindAt: later(startAt - h.remind * H), finalAt: later(startAt - h.final * H), deadlineAt: deadline };
}

/**
 * A check-in whose shift start moved (staff set Day or Night, or the site's shift times changed): the new times, or
 * null when nothing moved. Messages already sent stay sent, so nobody is texted twice; someone still booked gets the
 * same last-minute allowance as a late add, so an earlier start never unassigns them on the spot.
 */
export function retimeCheckin(row: { status: string; start_at: string }, startAt: number, now: number, h: CheckinHours = CHECKIN_DEFAULTS): Record<string, unknown> | null {
  if (Date.parse(row.start_at) === startAt || startAt <= now) return null;
  if (!['booked', 'checked_in', 'kept', 'not_required'].includes(row.status)) return null;
  const iso = (n: number | null) => (n == null ? null : new Date(n).toISOString());
  if (row.status !== 'booked') return { start_at: iso(startAt) };
  const t = checkinTimeline(startAt, now, h);
  return { start_at: iso(startAt), status: t.required ? 'booked' : 'not_required', opens_at: iso(t.opensAt), remind_at: iso(t.remindAt), final_at: iso(t.finalAt), deadline_at: iso(t.deadlineAt), late_add: t.lateAdd };
}

export type CheckinState = {
  status: string; opensAt: number; remindAt: number | null; finalAt: number | null; deadlineAt: number;
  openSent: boolean; reminderSent: boolean; finalSent: boolean; delivered: boolean; callListed: boolean;
};
export type Step = 'open' | 'reminder' | 'final' | 'unassign' | 'call_list' | null;

/** The one thing to do for this person now. Only the latest due message is sent; earlier ones are not sent late. */
export function nextCheckinStep(c: CheckinState, now: number): Step {
  if (c.status !== 'booked') return null;
  if (now >= c.deadlineAt) {
    if (c.delivered) return 'unassign';
    return c.callListed ? null : 'call_list'; // nothing confirmed delivered: staff call instead of an automatic unassign
  }
  if (c.finalAt != null && now >= c.finalAt) return c.finalSent ? null : 'final';
  if (c.remindAt != null && now >= c.remindAt) return c.reminderSent ? null : 'reminder';
  if (now >= c.opensAt) return c.openSent ? null : 'open';
  return null;
}

/** Local hour (0-23) in a zone. */
export function localHour(at: number, zone: string): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(at)));
}
/** Quiet hours: 9 PM to 7 AM local. Texts wait; emails and in-app notices still go. */
export const QUIET = { from: 21, to: 7 };
export const inQuietHours = (at: number, zone: string) => { const h = localHour(at, zone); return h >= QUIET.from || h < QUIET.to; };

/** Leave-by text inside quiet hours (owner rule, case by case): allowed only when the site switch is on and the person
 *  pressed "I'm coming", or staff switched it on for that person; and then only within 3 hours before the report time
 *  and never before 4 AM site time. `wait` = not allowed yet but will be before this shift's reminder window ends, so
 *  the one reminder is kept for then; `email` = keep the old behavior (text held, reminder goes by email). */
export const QUIET_TEXT = { withinMin: 180, notBeforeHour: 4, stepMin: 5 };
export type QuietTextChoice = { choice: 'text' | 'wait' | 'email'; reason: string };
export function quietTextChoice(o: { siteOn: boolean; personOn: boolean; pressedComing: boolean; now: number; reportAt: number; windowEnd: number; zone: string }): QuietTextChoice {
  if (!o.personOn && !o.siteOn) return { choice: 'email', reason: 'quiet hours: no text' };
  if (!o.personOn && !o.pressedComing) return { choice: 'email', reason: 'quiet hours: no text (did not press I\'m coming)' };
  const ok = (t: number) => t < o.reportAt && o.reportAt - t <= QUIET_TEXT.withinMin * 60_000 && localHour(t, o.zone) >= QUIET_TEXT.notBeforeHour;
  const why = o.personOn ? 'quiet hours: text allowed for this person' : 'quiet hours: text allowed for this site';
  if (ok(o.now)) return { choice: 'text', reason: why };
  for (let t = o.now + QUIET_TEXT.stepMin * 60_000; t < o.windowEnd; t += QUIET_TEXT.stepMin * 60_000) if (ok(t)) return { choice: 'wait', reason: 'quiet hours: waiting for 4 AM or 3 hours before report time' };
  return { choice: 'email', reason: 'quiet hours: no text (before 4 AM or over 3 hours before report time)' };
}

export const canKeepAnyway = (unassignedAt: number | null, now: number) => unassignedAt != null && now - unassignedAt <= KEEP_ANYWAY_MS && now >= unassignedAt;

export const CHECKIN_LABEL: Record<string, string> = {
  booked: 'Booked', checked_in: 'Checked in', cant_make_it: "Can't make it", unassigned_no_checkin: 'Unassigned (no check-in)',
  kept: 'Approved - back on roster', not_required: 'No check-in needed', cancelled: 'Date changed',
};
/** Sign-in links and missed sign-in texts go only to people who checked in (or were kept on / needed no check-in). */
export const mayGetSignInTexts = (status: string | null | undefined) => status == null || ['checked_in', 'kept', 'not_required'].includes(status);

/** Staff "Approve" for someone unassigned for not checking in. Someone who pressed "Request to be put back" can be
 *  approved at any time (the server also checks the site, the project and other sites); otherwise 2 hours. */
export const canApprove = (o: { unassignedAt: number | null; requestedBack: boolean }, now: number) => o.requestedBack || canKeepAnyway(o.unassignedAt, now);
/** Why an approval was refused, in staff words. */
export function approveProblem(reason: string | null | undefined, site?: string | null, message?: string | null): string {
  switch (reason) {
    case 'too_late': return 'The 2 hours to approve have passed and they did not ask to be put back. Assign them again from the roster.';
    case 'site_closed': return 'This site is closed.';
    case 'project_closed': return 'This project is closed.';
    case 'other_site': return `They are active on another site for the same dates${site ? ` (${site})` : ''}. Unassign them there first.`;
    case 'blocked': return message || 'The roster would not take them back.';
    default: return 'This check-in changed. Refresh and try again.';
  }
}
/** The approval text (owner wording, Dec 11 2026). {link} is the person's own assignment link, filled in at send time. */
export const APPROVAL_LINK = '{link}';
export function approvalText(lang: 'en' | 'es', f: { site: string; when: string }): string {
  return lang === 'es'
    ? `Fairfield Response Group: Tu solicitud fue aprobada. Regresas a ${f.site}, presentándote ${f.when}. Confirma y completa tus datos aquí: ${APPROVAL_LINK}. ¿Preguntas? Envía un mensaje al (855) 501-5395.`
    : `Fairfield Response Group: Your request has been approved. You're back on ${f.site}, reporting ${f.when}. Confirm and finish your details here: ${APPROVAL_LINK}. Questions? Text (855) 501-5395.`;
}
/** When quiet hours end at the site (7 AM): the first top of the hour from `at` that is outside them. */
export function quietEndsAt(at: number, zone: string): number {
  let t = Math.ceil(at / 3600_000) * 3600_000;
  for (let i = 0; i < 14 && inQuietHours(t, zone); i++) t += 3600_000;
  return t;
}
