import { assertEquals } from 'jsr:@std/assert@1';
import { looksSignedIn, waitMinutes, waitText } from './attemptLimits.ts';

Deno.test('lock wording is the owner wording, in both languages, and never says call', () => {
  assertEquals(waitText('en', 15), 'Too many tries. Try again in 15 minutes, or contact your supervisor or text (855) 501-5395.');
  assertEquals(waitText('es', 15), 'Demasiados intentos. Intente de nuevo en 15 minutos, o contacte a su supervisor o envie un texto al (855) 501-5395.');
  for (const l of ['en', 'es'] as const) assertEquals(/\bcall\b|llam/i.test(waitText(l, 15)), false);
});
Deno.test('an adjusted lock length and long waits are stated truthfully', () => {
  assertEquals(waitText('en', 30).includes('in 30 minutes'), true);
  assertEquals(waitText('en', 1).includes('in 1 minute,'), true);
  assertEquals(waitText('en', 600).includes('in 10 hours'), true);
  assertEquals(waitText('es', 600).includes('en 10 horas'), true);
  assertEquals(waitMinutes(1), 1); assertEquals(waitMinutes(61), 2); assertEquals(waitMinutes(900), 15);
});
Deno.test('only a signed-in session token is treated as possibly staff', () => {
  const jwt = (p: unknown) => `Bearer x.${btoa(JSON.stringify(p))}.y`;
  assertEquals(looksSignedIn(jwt({ role: 'anon' })), false);
  assertEquals(looksSignedIn(jwt({ role: 'authenticated', sub: 'u1' })), true);
  assertEquals(looksSignedIn(null), false); assertEquals(looksSignedIn('Bearer nonsense'), false);
});
