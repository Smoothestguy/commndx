import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { arrivalAllowed, arrivalStatus, clampEta, commuteFromTrip, currentTrip, driveMinutes, estimateCommute, etaMinutesFromClock, fence, leaveByAt, leaveReminderDue, nextReportAt, onMyWayAllowed, routeUrls } from './arrival.ts';

const Z = 'America/New_York', report = '2026-12-16T11:00:00Z'; // 0600 EST
const t = (s: string) => Date.parse(s);
const row = { report_at: report, eta_at: null, arrived_at: null, in_geofence: null, needs_review: false };

Deno.test('geofence uses the site radius; no coordinates means no geofence', () => {
  const site = { lat: 26.7153, lng: -80.0534, geofence_radius_m: 150 };
  assertEquals(fence(site, { lat: 26.7154, lng: -80.0534 }).inside, true);
  assertEquals(fence(site, { lat: 26.73, lng: -80.0534 }).inside, false);
  assertEquals(fence({ lat: null, lng: null }, { lat: 1, lng: 1 }), { has: false, inside: null, distance: null });
});
Deno.test("I've arrived opens on the report day and closes a day after the report time", () => {
  assertEquals(arrivalAllowed(report, Z, t('2026-12-16T04:59:00Z')), 'too_early'); // still Dec 15 at the site
  assertEquals(arrivalAllowed(report, Z, t('2026-12-16T05:01:00Z')), 'ok');
  assertEquals(arrivalAllowed(report, Z, t('2026-12-17T11:01:00Z')), 'too_late');
  assertEquals(arrivalAllowed(null, Z, 1), 'ok');
});
Deno.test('on my way: after checking in, or with an arrival link on a site without check-in', () => {
  const now = t('2026-12-16T10:00:00Z'), base = { checkinStatus: null, startAt: null, reportAt: report, hasArrival: true, arrived: false };
  assertEquals(onMyWayAllowed(base, now), 'ok');
  assertEquals(onMyWayAllowed({ ...base, hasArrival: false }, now), 'not_available');
  assertEquals(onMyWayAllowed({ ...base, arrived: true }, now), 'not_available');
  assertEquals(onMyWayAllowed({ ...base, checkinStatus: 'booked', startAt: report }, now), 'not_available');
  assertEquals(onMyWayAllowed({ ...base, checkinStatus: 'checked_in', startAt: report }, now), 'ok');
  assertEquals(onMyWayAllowed({ ...base, checkinStatus: 'checked_in', startAt: report }, t('2026-12-15T22:00:00Z')), 'too_early');
  assertEquals(onMyWayAllowed(base, t('2026-12-16T17:01:00Z')), 'too_early');
});
Deno.test('the typed arrival time is read in site time', () => {
  const now = t('2026-12-16T10:40:00Z'); // 0540 at the site
  assertEquals(etaMinutesFromClock('06:50', Z, now), 70);
  assertEquals(etaMinutesFromClock('5:40', Z, now), 0);
  assertEquals(etaMinutesFromClock('05:00', Z, now), null); // already passed
  assertEquals(etaMinutesFromClock('nope', Z, now), null);
});
Deno.test('roster wording', () => {
  const now = t('2026-12-16T10:40:00Z');
  assertEquals(arrivalStatus(row, Z, now).label, 'Not started');
  const left = { ...row, departed_at: '2026-12-16T10:05:00Z' };
  assertEquals(arrivalStatus({ ...left, eta_at: '2026-12-16T10:50:00Z' }, Z, now), { key: 'left', label: 'Left 5:05 AM · ETA 5:50 AM' });
  assertEquals(arrivalStatus({ ...left, eta_at: '2026-12-16T11:15:00Z' }, Z, now), { key: 'late', label: 'Running late · ETA 6:15 AM' });
  assertEquals(arrivalStatus({ ...row, eta_at: '2026-12-16T10:50:00Z' }, Z, now).label, 'On my way · ETA 5:50 AM');
  assertEquals(arrivalStatus({ ...left, eta_at: '2026-12-16T10:50:00Z', arrived_at: '2026-12-16T10:48:00Z', in_geofence: true }, Z, now).label, 'Arrived 5:48 AM ✓');
  assertEquals(arrivalStatus({ ...row, arrived_at: '2026-12-16T10:48:00Z', in_geofence: false, needs_review: true }, Z, now).key, 'arrived_off_site');
  const lb = { ...row, leave_by_at: '2026-12-16T10:15:00Z' };
  assertEquals(arrivalStatus(lb, Z, t('2026-12-16T10:29:00Z')).key, 'not_started');
  assertEquals(arrivalStatus(lb, Z, t('2026-12-16T10:30:00Z')), { key: 'not_left', label: 'Not left yet' });
  assertEquals(arrivalStatus({ ...lb, departed_at: '2026-12-16T10:31:00Z' }, Z, now).key, 'left');
});
Deno.test('ETA without a routing service: straight line x 1.3 at 45 mph, saved commute first', () => {
  const site = { lat: 26.7153, lng: -80.0534 }, from = { lat: 26.5153, lng: -80.0534 }; // about 22.2 km straight
  assertEquals(driveMinutes(from, site), 24); // 22.24 km x 1.3 = 28.9 km = 17.97 mi at 45 mph
  assertEquals(estimateCommute({ saved: 40, from, site }), { minutes: 40, source: 'commute' });
  assertEquals(estimateCommute({ saved: null, from, site }), { minutes: 24, source: 'gps' });
  assertEquals(estimateCommute({ home: from, site }), { minutes: 24, source: 'home' });
  assertEquals(estimateCommute({ site }), null);
  assertEquals(estimateCommute({ from, site: { lat: null, lng: null } }), null);
});
Deno.test('leave-by = report - commute - 15 min; one reminder from 15 min before to 15 min after', () => {
  const r = t(report), lb = leaveByAt(r, 45); // 0500 site time
  assertEquals(lb, t('2026-12-16T10:00:00Z'));
  const base = { leaveBy: lb, reportAt: r, departed: false, arrived: false, sent: false };
  assertEquals(leaveReminderDue(base, t('2026-12-16T09:44:00Z')), false);
  assertEquals(leaveReminderDue(base, t('2026-12-16T09:45:00Z')), true);
  assertEquals(leaveReminderDue(base, t('2026-12-16T10:14:00Z')), true);
  assertEquals(leaveReminderDue(base, t('2026-12-16T10:15:00Z')), false);
  assertEquals(leaveReminderDue({ ...base, departed: true }, t('2026-12-16T09:50:00Z')), false);
  assertEquals(leaveReminderDue({ ...base, sent: true }, t('2026-12-16T09:50:00Z')), false);
});
Deno.test('commute is arrival minus departure; the trip follows the shift', () => {
  assertEquals(commuteFromTrip('2026-12-16T10:05:00Z', '2026-12-16T10:48:00Z'), 43);
  assertEquals(commuteFromTrip(null, '2026-12-16T10:48:00Z'), null);
  assertEquals(commuteFromTrip('2026-12-15T10:05:00Z', '2026-12-16T10:48:00Z'), null);
  const h = 3600_000;
  assertEquals(currentTrip(100 * h, 80 * h, 104 * h, 90 * h), 100 * h); // before the first day
  assertEquals(currentTrip(100 * h, 124 * h, 148 * h, 107 * h), 124 * h); // first day over: next shift
  assertEquals(currentTrip(null, 124 * h, 148 * h, 131 * h), 148 * h);
  assertEquals(clampEta(5, 10), 10);
});
Deno.test('route links carry the destination and nothing else', () => {
  assert(routeUrls({ lat: 26.7, lng: -80.05 })!.google.includes('destination=26.7%2C-80.05'));
  assertEquals(routeUrls({ lat: 26.7, lng: -80.05 })!.waze, 'https://waze.com/ul?ll=26.7%2C-80.05&navigate=yes');
  assert(routeUrls({ address: '1 Main St, Town' })!.apple.includes('daddr=1%20Main%20St%2C%20Town'));
  assertEquals(routeUrls({}), null);
});
Deno.test('joining a job already running reports at the next shift start', () => {
  assertEquals(nextReportAt(500, 100, 200, 50), 500);
  assertEquals(nextReportAt(10, 100, 200, 50), 100);
  assertEquals(nextReportAt(null, 100, 200, 150), 200);
});
