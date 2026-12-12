import { assertEquals } from 'jsr:@std/assert';
import { approvalText, approveProblem, canApprove, quietEndsAt, canKeepAnyway, checkinTimeline, retimeCheckin, inQuietHours, mayGetSignInTexts, nextCheckinStep, type CheckinState } from './checkin.ts';
import { SHORT_TEXTS, TEXT_KEYS, gsm7Length, renderShortText, shortTextProblems } from './shortTexts.ts';

const H = 3600_000, start = Date.parse('2026-12-12T11:00:00Z'); // 0600 Eastern
Deno.test('default timeline: opens 48h, reminder 24h, final warning 14h, deadline 12h before start', () => {
  const t = checkinTimeline(start, start - 100 * H);
  assertEquals([t.opensAt, t.remindAt, t.finalAt, t.deadlineAt].map((x) => (start - x!) / H), [48, 24, 14, 12]);
  assertEquals([t.required, t.lateAdd], [true, false]);
});
Deno.test('booked between steps: check-in opens at once and past steps are skipped', () => {
  const t = checkinTimeline(start, start - 20 * H);
  assertEquals([t.opensAt, t.remindAt, (start - t.finalAt!) / H, (start - t.deadlineAt) / H], [start - 20 * H, null, 14, 12]);
});
Deno.test('last-minute add: due within 2h, or 1h before start if sooner; same-day fill after start needs none', () => {
  assertEquals(checkinTimeline(start, start - 10 * H).deadlineAt, start - 8 * H);
  assertEquals(checkinTimeline(start, start - 2 * H).deadlineAt, start - 1 * H);
  assertEquals(checkinTimeline(start, start - 10 * H).lateAdd, true);
  assertEquals(checkinTimeline(start, start + 1).required, false);
  assertEquals(checkinTimeline(start, start - 0.5 * H).required, false);
});
const t = checkinTimeline(start, start - 100 * H);
const st = (o: Partial<CheckinState> = {}): CheckinState => ({ status: 'booked', opensAt: t.opensAt, remindAt: t.remindAt, finalAt: t.finalAt, deadlineAt: t.deadlineAt, openSent: false, reminderSent: false, finalSent: false, delivered: false, callListed: false, ...o });
Deno.test('steps in order, each once', () => {
  assertEquals(nextCheckinStep(st(), start - 49 * H), null);
  assertEquals(nextCheckinStep(st(), start - 47 * H), 'open');
  assertEquals(nextCheckinStep(st({ openSent: true }), start - 47 * H), null);
  assertEquals(nextCheckinStep(st({ openSent: true }), start - 23 * H), 'reminder');
  assertEquals(nextCheckinStep(st({ openSent: true, reminderSent: true }), start - 13.5 * H), 'final');
  assertEquals(nextCheckinStep(st(), start - 13.5 * H), 'final'); // only the latest due message, not three at once
});
Deno.test('deadline: unassign only when a message was confirmed delivered, else staff call list once', () => {
  assertEquals(nextCheckinStep(st({ finalSent: true, delivered: true }), start - 12 * H), 'unassign');
  assertEquals(nextCheckinStep(st({ finalSent: true }), start - 12 * H), 'call_list');
  assertEquals(nextCheckinStep(st({ finalSent: true, callListed: true }), start - 11 * H), null);
  assertEquals(nextCheckinStep(st({ status: 'checked_in', delivered: true }), start - 11 * H), null);
  assertEquals(nextCheckinStep(st({ status: 'cant_make_it', delivered: true }), start - 11 * H), null);
});
Deno.test('quiet hours are 9 PM to 7 AM local', () => {
  const z = 'America/New_York';
  assertEquals(inQuietHours(Date.parse('2026-12-12T04:30:00Z'), z), true);  // 2330
  assertEquals(inQuietHours(Date.parse('2026-12-12T11:59:00Z'), z), true);  // 0659
  assertEquals(inQuietHours(Date.parse('2026-12-12T12:00:00Z'), z), false); // 0700
  assertEquals(inQuietHours(Date.parse('2026-12-13T01:59:00Z'), z), false); // 2059
  assertEquals(inQuietHours(Date.parse('2026-12-13T02:00:00Z'), z), true);  // 2100
});
Deno.test('keep anyway lasts 2 hours', () => {
  assertEquals(canKeepAnyway(start, start + 2 * H), true);
  assertEquals(canKeepAnyway(start, start + 2 * H + 1), false);
  assertEquals(canKeepAnyway(null, start), false);
});
Deno.test('sign-in texts only for people who checked in', () => {
  assertEquals(['booked', 'cant_make_it', 'unassigned_no_checkin'].map(mayGetSignInTexts), [false, false, false]);
  assertEquals(['checked_in', 'kept', 'not_required', null].map(mayGetSignInTexts), [true, true, true, true]);
});
Deno.test('every short text is one GSM-7 segment in both languages, even with a long site name', () => {
  const vars = { site_short: 'Palm Beach-Traffic Barrier Set Up #5052 – Área Norte Extended Name', day: 'Sat', date: 'Dec 12', time: '0600', tz: 'ET', deadline: 'Fri 6PM ET', link: 'https://fairfieldrg.com/confirm/' + 'A'.repeat(32) };
  for (const key of TEXT_KEYS) for (const lang of ['en', 'es'] as const) {
    assertEquals(gsm7Length(SHORT_TEXTS[key][lang].replace(/\{\w+\}/g, '')) != null, true, `${key} ${lang} wording`);
    const r = renderShortText(key, lang, vars);
    assertEquals(r.ok, true, `${key} ${lang}: ${r.length} ${r.text}`);
    assertEquals(r.text.includes(vars.link), true);
    assertEquals(shortTextProblems(key, SHORT_TEXTS[key][lang]), []);
  }
  assertEquals(SHORT_TEXTS.last_call.en.includes('unassigned from the project'), true);
  assertEquals(TEXT_KEYS.some((k) => /releas/i.test(SHORT_TEXTS[k].en)), false);
});
Deno.test('owner wording with emoji or no link is refused', () => {
  assertEquals(shortTextProblems('booked', 'FRG: booked 🎉 {link}').length, 1);
  assertEquals(shortTextProblems('booked', 'FRG: booked').length >= 1, true);
});

Deno.test('leave-by text in quiet hours: off by default, site switch needs "I\'m coming", 3 hours, never before 4 AM', async () => {
  const { quietTextChoice } = await import('./checkin.ts');
  const z = 'America/New_York', t = (s: string) => Date.parse(s);
  // Report 0600 ET (11:00Z); the reminder window here ends at 0530 ET.
  const base = { siteOn: false, personOn: false, pressedComing: true, reportAt: t('2026-12-16T11:00:00Z'), windowEnd: t('2026-12-16T10:30:00Z'), zone: z, now: t('2026-12-16T09:45:00Z') };
  assertEquals(quietTextChoice(base).choice, 'email');                                             // both switches off: held, email
  assertEquals(quietTextChoice({ ...base, siteOn: true }).choice, 'text');                         // 0445 ET, 75 min before
  assertEquals(quietTextChoice({ ...base, siteOn: true, pressedComing: false }).choice, 'email');  // site on, never pressed I'm coming
  assertEquals(quietTextChoice({ ...base, personOn: true, pressedComing: false }).choice, 'text'); // staff switched this person on
  // 0350 ET: before 4 AM, but 4 AM falls inside the window, so the one reminder waits.
  assertEquals(quietTextChoice({ ...base, siteOn: true, now: t('2026-12-16T08:50:00Z') }).choice, 'wait');
  assertEquals(quietTextChoice({ ...base, siteOn: true, now: t('2026-12-16T09:00:00Z') }).choice, 'text'); // 0400 exactly
  // Report 0430 ET, long commute: the window closes at 0345, so no text can ever go: email.
  assertEquals(quietTextChoice({ ...base, siteOn: true, reportAt: t('2026-12-16T09:30:00Z'), windowEnd: t('2026-12-16T08:45:00Z'), now: t('2026-12-16T08:20:00Z') }).choice, 'email');
  // Long commute, 4 hours before a 0900 report (0500 ET): outside 3 hours and the window ends first: email.
  assertEquals(quietTextChoice({ ...base, siteOn: true, reportAt: t('2026-12-16T14:00:00Z'), windowEnd: t('2026-12-16T10:30:00Z'), now: t('2026-12-16T10:00:00Z') }).choice, 'email');
  // Exactly 3 hours before is allowed; evening quiet hours (2130 ET for a 2300 report) too.
  assertEquals(quietTextChoice({ ...base, siteOn: true, reportAt: t('2026-12-16T14:00:00Z'), windowEnd: t('2026-12-16T11:30:00Z'), now: t('2026-12-16T11:00:00Z') }).choice, 'text');
  assertEquals(quietTextChoice({ ...base, siteOn: true, reportAt: t('2026-12-17T04:00:00Z'), windowEnd: t('2026-12-17T03:00:00Z'), now: t('2026-12-17T02:30:00Z') }).choice, 'text');
});

Deno.test('Approve: 2 hours, unless the person asked to be put back', () => {
  const un = Date.parse('2026-12-11T12:00:00Z');
  assertEquals(canApprove({ unassignedAt: un, requestedBack: false }, un + 1 * H), true);
  assertEquals(canApprove({ unassignedAt: un, requestedBack: false }, un + 3 * H), false);
  assertEquals(canApprove({ unassignedAt: un, requestedBack: true }, un + 30 * H), true);
  assertEquals(approveProblem('other_site', 'ZZ TEST B'), 'They are active on another site for the same dates (ZZ TEST B). Unassign them there first.');
});
Deno.test('approval text is the owner wording in both languages, with the personal link and no address or pay', () => {
  assertEquals(approvalText('en', { site: 'ZZ TEST Site', when: 'Sat, Dec 12 at 7:00 AM ET' }),
    "Fairfield Response Group: Your request has been approved. You're back on ZZ TEST Site, reporting Sat, Dec 12 at 7:00 AM ET. Confirm and finish your details here: {link}. Questions? Text (855) 501-5395.");
  assertEquals(approvalText('es', { site: 'ZZ TEST Site', when: 'sáb, 12 dic a las 7:00 AM ET' }),
    'Fairfield Response Group: Tu solicitud fue aprobada. Regresas a ZZ TEST Site, presentándote sáb, 12 dic a las 7:00 AM ET. Confirma y completa tus datos aquí: {link}. ¿Preguntas? Envía un mensaje al (855) 501-5395.');
});
Deno.test('a text held in quiet hours goes out at 7 AM at the site', () => {
  const z = 'America/New_York';
  assertEquals(new Date(quietEndsAt(Date.parse('2026-12-12T03:30:00Z'), z)).toISOString(), '2026-12-12T12:00:00.000Z'); // 10:30 PM -> 7 AM ET
  assertEquals(new Date(quietEndsAt(Date.parse('2026-12-12T10:10:00Z'), z)).toISOString(), '2026-12-12T12:00:00.000Z'); // 5:10 AM -> 7 AM ET
  assertEquals(inQuietHours(quietEndsAt(Date.parse('2026-12-12T03:30:00Z'), 'America/Chicago'), 'America/Chicago'), false);
});

Deno.test('a staff shift change re-times the open check-in on the next run, without unassigning on the spot', () => {
  const hr = 3600_000, now = Date.parse('2026-12-12T15:00:00Z');
  const dayStart = Date.parse('2026-12-14T12:00:00Z'), nightStart = Date.parse('2026-12-15T00:00:00Z');
  const at = (n: number) => new Date(n).toISOString();
  // Nothing moved: nothing to do.
  assertEquals(retimeCheckin({ status: 'booked', start_at: at(dayStart) }, dayStart, now), null);
  // Day -> Night: the start and the deadline both move later.
  const later = retimeCheckin({ status: 'booked', start_at: at(dayStart) }, nightStart, now)!;
  assertEquals(later.start_at, at(nightStart));
  assertEquals(later.status, 'booked');
  assertEquals(later.deadline_at, at(checkinTimeline(nightStart, now).deadlineAt));
  // Night -> Day inside the old deadline: they get the last-minute allowance, never a deadline already in the past.
  const soon = now + 6 * hr;
  const earlier = retimeCheckin({ status: 'booked', start_at: at(soon + 12 * hr) }, soon, now)!;
  assertEquals(earlier.status, 'booked');
  assertEquals(Date.parse(earlier.deadline_at as string) > now, true);
  // Already checked in or approved: only the start moves; a finished or cancelled check-in is left alone.
  assertEquals(retimeCheckin({ status: 'checked_in', start_at: at(dayStart) }, nightStart, now), { start_at: at(nightStart) });
  assertEquals(retimeCheckin({ status: 'kept', start_at: at(dayStart) }, nightStart, now), { start_at: at(nightStart) });
  assertEquals(retimeCheckin({ status: 'unassigned_no_checkin', start_at: at(dayStart) }, nightStart, now), null);
  assertEquals(retimeCheckin({ status: 'booked', start_at: at(dayStart) }, now - hr, now), null);
});
