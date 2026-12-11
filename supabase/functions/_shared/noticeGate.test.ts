import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { blockedSet, noticeBlocked, signatureGrace, withinSignatureGrace } from './noticeGate.ts';

Deno.test('blocked ids come back as a lookup; nothing asked means nothing blocked', async () => {
  assertEquals([...blockedSet(['a', 'b'])], ['a', 'b']);
  assertEquals(blockedSet(null).size, 0);
  let called = 0;
  const db = { rpc: () => { called++; return Promise.resolve({ data: [], error: null }); } };
  assertEquals((await noticeBlocked(db, [])).size, 0);
  assertEquals(called, 0);
});
Deno.test('the project or site is passed to the database rule, and duplicates are asked once', async () => {
  let seen: Record<string, unknown> = {};
  const db = { rpc: (_n: string, a: Record<string, unknown>) => { seen = a; return Promise.resolve({ data: ['p2'], error: null }); } };
  const out = await noticeBlocked(db, ['p1', 'p2', 'p2', null], { locationId: 'site-1' });
  assertEquals(seen, { p_personnel_ids: ['p1', 'p2'], p_project_id: null, p_location_id: 'site-1' });
  assertEquals(out.has('p2'), true); assertEquals(out.has('p1'), false);
});
Deno.test('a failed roster check stops the send instead of letting it through', async () => {
  const db = { rpc: () => Promise.resolve({ data: null, error: { message: 'down' } }) };
  await assertRejects(() => noticeBlocked(db, ['p1'], { projectId: 'x' }), Error, 'Roster check failed');
});
Deno.test('timesheet signature requests: allowed up to 7 days after leaving the project, not after', async () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const ago = (days: number) => new Date(now - days * 86400000).toISOString();
  assertEquals(withinSignatureGrace(ago(1), now), true);
  assertEquals(withinSignatureGrace(ago(7), now), true);
  assertEquals(withinSignatureGrace(ago(7.01), now), false);
  assertEquals(withinSignatureGrace(ago(-1), now), false);
  assertEquals(withinSignatureGrace(null, now), false);
  const db = { rpc: () => Promise.resolve({ data: [{ personnel_id: 'a', left_at: ago(3) }, { personnel_id: 'b', left_at: ago(9) }], error: null }) };
  assertEquals([...await signatureGrace(db, ['a', 'b', 'c'], 'site-1', now)], ['a']);
  const down = { rpc: () => Promise.resolve({ data: null, error: { message: 'down' } }) };
  await assertRejects(() => signatureGrace(down, ['a'], 'site-1', now), Error, 'Roster check failed');
});
