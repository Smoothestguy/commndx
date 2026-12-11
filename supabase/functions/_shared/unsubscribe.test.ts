import { assertEquals } from 'jsr:@std/assert';
import { maskEmail, unsubscribeLinks, verifyUnsubscribe } from './unsubscribe.ts';

const S = 'test-secret';
Deno.test('a link verifies only for the address it was made for', async () => {
  const l = await unsubscribeLinks(' Ana@Example.com ', 'https://site.test', S, 'https://fn.test');
  const q = new URL(l!.page).searchParams;
  assertEquals(await verifyUnsubscribe(q.get('e'), q.get('t'), S), 'ana@example.com');
  assertEquals(new URL(l!.oneClick).pathname, '/email-unsubscribe');
  const other = new URL((await unsubscribeLinks('bob@example.com', 'https://site.test', S, 'https://fn.test'))!.page).searchParams;
  assertEquals(await verifyUnsubscribe(other.get('e'), q.get('t'), S), null);
  assertEquals(await verifyUnsubscribe(q.get('e'), q.get('t'), 'another-secret'), null);
  assertEquals(await verifyUnsubscribe(q.get('e'), null, S), null);
});
Deno.test('no secret means no link', async () => assertEquals(await unsubscribeLinks('a@b.co', 'https://site.test', '', 'https://fn.test'), null));
Deno.test('masks the address', () => assertEquals(maskEmail('ana@example.com'), 'a•••@example.com'));
