import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { nextStage, defaultStepText, stepTextProblem, fillLink, redactLink, stepChannels, whenLabel, groupKey, LINK } from './nextStep.ts';

const base = { hasPhone: true, textBlocked: false, textExempt: false, quiet: false, hasEmail: true, emailBounced: false, emailOff: false, emailWording: true, allOff: false };

Deno.test('not onboarded gets onboarding first; everyone else gets the arrival link', () => {
  assertEquals(nextStage({ onboarded: false }), 'onboarding');
  assertEquals(nextStage({ onboarded: true }), 'arrival');
});
Deno.test('wording carries the link once and never an address or punch link', () => {
  for (const stage of ['onboarding', 'arrival'] as const) for (const lang of ['en', 'es'] as const) {
    const t = defaultStepText(stage, lang, { site: '5052 Palm Beach', city: 'West Palm Beach, FL', start: 'Sat Dec 12, 0600 EST' });
    assertEquals(stepTextProblem(t), null);
    assert(!/punch|check in|clock/i.test(t));
  }
  assertEquals(defaultStepText('arrival', 'en', { site: '5052 Palm Beach', city: 'West Palm Beach, FL', start: 'Sat Dec 12, 0600 EST' }),
    "FRG: You're assigned to 5052 Palm Beach, West Palm Beach, FL. Report Sat Dec 12, 0600 EST. Your day-one arrival link: {link}");
  assert(defaultStepText('arrival', 'es', { site: 'A' }).includes('avisar tu llegada: {link}'));
  assert(defaultStepText('onboarding', 'en', { site: 'A', city: 'B', start: 'S' }).includes('Finish onboarding to keep your spot: {link}'));
});
Deno.test('an edited text must keep the link exactly once', () => {
  assert(stepTextProblem('Hello'));
  assert(stepTextProblem(`a ${LINK} b ${LINK}`));
  assert(stepTextProblem(''));
  assert(stepTextProblem('x'.repeat(700) + LINK));
  assertEquals(fillLink('Go: {link}', 'https://x/y'), 'Go: https://x/y');
  assertEquals(redactLink('Go: {link}'), 'Go: (private link omitted)');
});
Deno.test('channels respect opt-out, quiet hours and preferences', () => {
  assertEquals(stepChannels(base).line, 'Will send by text and email');
  assertEquals(stepChannels({ ...base, textBlocked: true }).line, 'Will send by email');
  assertEquals(stepChannels({ ...base, quiet: true, hasEmail: false }).line, 'Not allowed (quiet hours (9 PM-7 AM at the site): no text now; no email on file)');
  assertEquals(stepChannels({ ...base, emailOff: true }).line, 'Will send by text');
  assertEquals(stepChannels({ ...base, textBlocked: true, hasEmail: false }).line, 'Not allowed (opted out of texts; no email on file)');
  const off = stepChannels({ ...base, allOff: true });
  assertEquals([off.text, off.email], [false, false]);
  assertEquals(stepChannels({ ...base, emailWording: false, textExempt: true }).text, false);
});
Deno.test('date wording is site-local and translated', () => {
  const at = Date.parse('2026-12-12T11:00:00Z');
  assertEquals(whenLabel(at, 'America/New_York', 'en'), 'Sat Dec 12, 0600 EST');
  assert(/^s[aá]b/i.test(whenLabel(at, 'America/New_York', 'es')));
  assert(groupKey('arrival', 'en', 'a') !== groupKey('arrival', 'es', 'a'));
});
