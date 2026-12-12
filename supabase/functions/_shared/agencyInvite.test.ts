import { assert, assertEquals } from 'jsr:@std/assert@1';
import { INVITE_TEXT, inviteExpired } from './agencyInvite.ts';

Deno.test('agency admin invite text: owner wording in both languages, with the link and the company text line', () => {
  assertEquals(INVITE_TEXT.en('DOM SOLUTIONS', 'https://x.test/vendor/agency/login', '(855) 501-5395'),
    'DOM SOLUTIONS has been set up on the Fairfield Response Group contractor portal. Sign in here to add your team: https://x.test/vendor/agency/login. Questions? Text (855) 501-5395.');
  const es = INVITE_TEXT.es('DOM SOLUTIONS', 'https://x.test/l', '(855) 501-5395');
  assert(es.includes('DOM SOLUTIONS') && es.includes('https://x.test/l') && es.includes('(855) 501-5395'));
  for (const t of [INVITE_TEXT.en('A', 'L', 'N'), es]) assert(!/\$|pay|rate|pago|tarifa/i.test(t));
});
Deno.test('an invitation expires only while nobody has signed in', () => {
  const past = new Date(Date.now() - 1000).toISOString(), future = new Date(Date.now() + 1000).toISOString();
  assertEquals(inviteExpired({ status: 'invited', invite_expires_at: past }), true);
  assertEquals(inviteExpired({ status: 'invited', invite_expires_at: future }), false);
  assertEquals(inviteExpired({ status: 'invited', invite_expires_at: null }), false);
  assertEquals(inviteExpired({ status: 'active', invite_expires_at: past }), false);
});
