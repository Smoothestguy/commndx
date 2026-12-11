import { assert, assertEquals } from 'jsr:@std/assert';
import { sendTemplateEmail, UNSUBSCRIBED } from './emailSend.ts';

// Job-opening emails: never to someone who unsubscribed; always with the one-click unsubscribe headers.
const env = { RESEND_API_KEY: 'k', UNSUBSCRIBE_SECRET: 's', SUPABASE_URL: 'https://fn.test', SITE_URL: 'https://site.test' };
const db = (optedOut: boolean) => ({ rpc: (_n: string, _a: unknown) => Promise.resolve({ data: optedOut, error: null }) });
async function withStubs(run: (calls: { url: string; body: Record<string, unknown> }[]) => Promise<void>) {
  const realFetch = globalThis.fetch, realGet = Deno.env.get;
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  Deno.env.get = (k: string) => (env as Record<string, string>)[k];
  globalThis.fetch = ((url: string, init: RequestInit) => { calls.push({ url: String(url), body: JSON.parse(String(init.body)) }); return Promise.resolve(new Response(JSON.stringify({ id: 'e1' }), { status: 200 })); }) as typeof fetch;
  try { await run(calls); } finally { globalThis.fetch = realFetch; Deno.env.get = realGet; }
}
const vars = { first_name: 'Ana', position: 'General Labor', link: 'https://site.test/apply/x' };

Deno.test('a job-opening email is not sent to someone who unsubscribed', () => withStubs(async (calls) => {
  const r = await sendTemplateEmail(db(true), 'workforce_invite', 'en', 'ana@example.com', vars, {}, { stored: null });
  assertEquals(r.ok, false); assertEquals(r.error, UNSUBSCRIBED); assertEquals(calls.length, 0);
}));
Deno.test('a job-opening email carries the one-click unsubscribe headers, link and postal address', () => withStubs(async (calls) => {
  const r = await sendTemplateEmail(db(false), 'workforce_invite', 'en', 'ana@example.com', vars, {}, { stored: null });
  assertEquals(r.ok, true); assertEquals(calls.length, 1);
  const h = calls[0].body.headers as Record<string, string>;
  assert(/^<https:\/\/fn\.test\/functions\/v1\/email-unsubscribe\?e=.+&t=.+>$/.test(h['List-Unsubscribe']));
  assertEquals(h['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert(String(calls[0].body.html).includes('https://site.test/unsubscribe?e='));
  assert(String(calls[0].body.text).includes('14653 Northwest Fwy, Suite 138, Houston, TX 77040'));
}));
Deno.test('other emails are sent regardless and carry no unsubscribe headers', () => withStubs(async (calls) => {
  const r = await sendTemplateEmail(db(true), 'verification_code', 'en', 'ana@example.com', { code: '123456' }, {}, { stored: null });
  assertEquals(r.ok, true); assertEquals(calls[0].body.headers, undefined);
}));
