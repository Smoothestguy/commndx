import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { arrivalAllowed, arrivalStatus, etaMinutesFromClock, fence, nextReportAt, onMyWayAllowed, routeUrls } from './arrival.ts';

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
  assertEquals(arrivalStatus(row, Z).label, 'Not started');
  assertEquals(arrivalStatus({ ...row, eta_at: '2026-12-16T10:50:00Z' }, Z), { key: 'on_way', label: 'On my way · ETA 5:50 AM' });
  assertEquals(arrivalStatus({ ...row, eta_at: '2026-12-16T11:20:00Z' }, Z), { key: 'late', label: 'On my way · ETA 6:20 AM' });
  assertEquals(arrivalStatus({ ...row, eta_at: '2026-12-16T10:50:00Z', arrived_at: '2026-12-16T10:48:00Z', in_geofence: true }, Z).label, 'Arrived 5:48 AM ✓');
  assertEquals(arrivalStatus({ ...row, arrived_at: '2026-12-16T10:48:00Z', in_geofence: false, needs_review: true }, Z).key, 'arrived_off_site');
});
Deno.test('route links carry the destination and nothing else', () => {
  assert(routeUrls({ lat: 26.7, lng: -80.05 })!.google.includes('destination=26.7%2C-80.05'));
  assert(routeUrls({ address: '1 Main St, Town' })!.apple.includes('daddr=1%20Main%20St%2C%20Town'));
  assertEquals(routeUrls({}), null);
});
Deno.test('joining a job already running reports at the next shift start', () => {
  assertEquals(nextReportAt(500, 100, 200, 50), 500);
  assertEquals(nextReportAt(10, 100, 200, 50), 100);
  assertEquals(nextReportAt(null, 100, 200, 150), 200);
});
