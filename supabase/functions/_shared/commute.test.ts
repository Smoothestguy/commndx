import { assertEquals } from 'jsr:@std/assert@1';
import { commuteAsk, commutePoint, workerTrip } from './commute.ts';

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
