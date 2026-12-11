import { assertEquals } from 'jsr:@std/assert@1';
import { arrivalReading, commuteAsk, commutePoint, workerTrip } from './commute.ts';

Deno.test('the commute question is asked once: not after allowing, and not again on an assignment where they said no', () => {
  assertEquals(commuteAsk({ allowed: false, declinedAt: null }), true);
  assertEquals(commuteAsk({ allowed: true, declinedAt: null }), false);
  assertEquals(commuteAsk({ allowed: false, declinedAt: '2026-12-11T12:00:00Z' }), false);
});

Deno.test('declined or unanswered: the time is recorded with no location point', () => {
  const pos = { lat: 29.7, lng: -95.4 };
  assertEquals(commutePoint(true, pos), pos);
  assertEquals(commutePoint(false, pos), null);
});

Deno.test('a worker sees only their commute times: no status, approval, payable minutes or flags', () => {
  const seen = workerTrip({ id: 't', work_date: '2026-12-14', direction: 'to_work', departed_at: 'a', ended_at: 'b', minutes: 75, status: 'approved', approved_minutes: 75, payable_minutes: 15,
    for_review: true, flags: ['over_estimate'], estimate_minutes: 70, location: { name: 'Site 4' } });
  assertEquals(Object.keys(seen).sort(), ['departed_at', 'direction', 'ended_at', 'id', 'location', 'minutes', 'open', 'work_date']);
  assertEquals(seen.open, false);
  assertEquals(/pay|approv|review|status|threshold/i.test(JSON.stringify(seen)), false);
});

Deno.test("I've arrived after Don't allow: the on-site result and accuracy stay on the arrival record, no point is kept", () => {
  const pos = { lat: 27.64, lng: -80.4 }, fence = { inside: true, distance: 40 };
  assertEquals(arrivalReading(false, pos, 12, fence), { arrived_lat: null, arrived_lng: null, arrived_accuracy_m: 12, in_geofence: true, distance_m: 40 });
  assertEquals(arrivalReading(true, pos, 12, fence), { arrived_lat: 27.64, arrived_lng: -80.4, arrived_accuracy_m: 12, in_geofence: true, distance_m: 40 });
  assertEquals(arrivalReading(false, null, undefined, { inside: null, distance: null }).in_geofence, null); // no reading at all
  assertEquals(commutePoint(false, pos), null); // and the commute trip of someone who said no gets no point
});
