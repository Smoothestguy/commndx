import { assertEquals } from 'jsr:@std/assert@1';
import { digestDue, digestText } from './aiWatch.ts';
Deno.test('digest goes out once a day at 7 AM Central', () => {
  assertEquals(digestDue(new Date('2026-12-11T12:59:00Z'), null), false);            // 6:59 AM CT
  assertEquals(digestDue(new Date('2026-12-11T13:00:00Z'), null), true);             // 7:00 AM CT
  assertEquals(digestDue(new Date('2026-12-11T13:30:00Z'), '2026-12-11T13:00:05Z'), false);
  assertEquals(digestDue(new Date('2026-12-12T13:05:00Z'), '2026-12-11T13:00:05Z'), true);
});
Deno.test('digest is a short plain sentence', () => {
  assertEquals(digestText([]), 'Nothing was flagged in the last 24 hours.');
  assertEquals(digestText(['clock', 'clock', 'late']), 'In the last 24 hours: 1 late arrival, 2 time records to check.');
});
