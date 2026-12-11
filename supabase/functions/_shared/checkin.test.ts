import { assertEquals } from 'jsr:@std/assert';
import { canKeepAnyway, checkinTimeline, inQuietHours, mayGetSignInTexts, nextCheckinStep, type CheckinState } from './checkin.ts';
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
