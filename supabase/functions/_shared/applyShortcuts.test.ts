import { assertEquals } from 'jsr:@std/assert@1';
import { decideJobsReply, isJobsKeyword, NO_JOBS_TEXT, normPhone, twilioSignature, twiml } from './applyShortcuts.ts';

const links = [1, 2, 3, 4].map((i) => ({ title: `Job ${i}`, url: `https://x/apply/p${i}?t=abc${i}` }));

Deno.test('exact keywords only', () => {
  for (const k of ['JOBS', 'jobs', ' Job ', 'trabajo', 'TRABAJOS']) assertEquals(isJobsKeyword(k), true);
  for (const k of ['jobs please', 'any jobs?', 'JOBSS', '', 'STOP', 'trabajo hoy']) assertEquals(isJobsKeyword(k), false);
});
Deno.test('opted-out number gets no reply', () => assertEquals(decideJobsReply({ body: 'JOBS', optedOut: true, links }), { reply: null, reason: 'opted_out' }));
Deno.test('non-keyword never replies, even with jobs', () => assertEquals(decideJobsReply({ body: 'hello', optedOut: false, links }).reply, null));
Deno.test('caps at three postings', () => {
  const d = decideJobsReply({ body: 'trabajos', optedOut: false, links });
  assertEquals(d.reason, 'jobs');
  assertEquals(d.reply!.includes('Job 3'), true);
  assertEquals(d.reply!.includes('Job 4'), false);
});
Deno.test('no open postings reply', () => assertEquals(decideJobsReply({ body: 'job', optedOut: false, links: [] }), { reply: NO_JOBS_TEXT, reason: 'no_jobs' }));
Deno.test('phone normalization', () => { assertEquals(normPhone('+1 (555) 123-4567'), '5551234567'); assertEquals(normPhone('123'), null); });
Deno.test('twiml escapes', () => assertEquals(twiml('a&b'), '<?xml version="1.0" encoding="UTF-8"?><Response><Message>a&amp;b</Message></Response>'));
Deno.test('twilio signature matches documented example', async () => {
  // Expected value cross-checked with an independent Python hmac/sha1 computation.
  const sig = await twilioSignature('12345', 'https://mycompany.com/myapp.php?foo=1&bar=2', { CallSid: 'CA1234567890ABCDE', Caller: '+12349013030', Digits: '1234', From: '+12349013030', To: '+18005551212' });
  assertEquals(sig, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
});
