import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { arrivalAllowed, arrivalStatus, fence, nextReportAt, routeUrls, trackingWindow } from './arrival.ts';

const Z = 'America/New_York', report = '2026-12-16T11:00:00Z'; // 0600 EST
const t = (s: string) => Date.parse(s);
const row = { report_at: report, share_consent_at: null, last_position_at: null, eta_at: null, arrived_at: null, in_geofence: null, needs_review: false };

Deno.test('geofence uses the site radius; no coordinates means no geofence', () => {
  const site = { lat: 26.7153, lng: -80.0534, geofence_radius_m: 150 };
  assertEquals(fence(site, { lat: 26.7154, lng: -80.0534 }).inside, true);
  assertEquals(fence(site, { lat: 26.73, lng: -80.0534 }).inside, false);
  assertEquals(fence({ lat: null, lng: null }, { lat: 1, lng: 1 }), { has: false, inside: null, distance: null });
});
Deno.test('sharing runs only on day one and stops 2 hours after the report time', () => {
  assertEquals(trackingWindow(report, Z, t('2026-12-16T04:59:00Z')).open, false); // still Dec 15 at the site
  assertEquals(trackingWindow(report, Z, t('2026-12-16T05:01:00Z')).open, true);
  assertEquals(trackingWindow(report, Z, t('2026-12-16T13:00:00Z')).open, true);
  assertEquals(trackingWindow(report, Z, t('2026-12-16T13:01:00Z')).open, false);
  assertEquals(trackingWindow(null, Z, 1).open, false);
  assertEquals(arrivalAllowed(report, Z, t('2026-12-15T20:00:00Z')), 'too_early');
  assertEquals(arrivalAllowed(report, Z, t('2026-12-16T15:00:00Z')), 'ok');
  assertEquals(arrivalAllowed(null, Z, 1), 'ok');
});
Deno.test('roster wording', () => {
  const now = t('2026-12-16T10:40:00Z');
  assertEquals(arrivalStatus(row, now, Z).label, 'Not started');
  const moving = { ...row, share_consent_at: 'x', last_position_at: '2026-12-16T10:39:00Z' };
  assertEquals(arrivalStatus({ ...moving, eta_at: '2026-12-16T10:52:00Z' }, now, Z).label, 'On the way · ETA 5:52 AM');
  assertEquals(arrivalStatus({ ...moving, eta_at: '2026-12-16T11:20:00Z' }, now, Z).label, 'Running late · ETA 6:20 AM');
  assertEquals(arrivalStatus({ ...moving, last_position_at: '2026-12-16T10:00:00Z', eta_at: '2026-12-16T10:52:00Z' }, now, Z).label, 'Not started'); // stale
  assertEquals(arrivalStatus({ ...row, arrived_at: '2026-12-16T10:48:00Z', in_geofence: true }, now, Z).label, 'Arrived 5:48 AM ✓ (in geofence)');
  assertEquals(arrivalStatus({ ...row, arrived_at: '2026-12-16T10:48:00Z', in_geofence: false, needs_review: true }, now, Z).key, 'arrived_off_site');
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
