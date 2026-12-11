import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { nextStage, defaultStepText, stepTextProblem, fillLink, redactLink, stepChannels, whenLabel, groupKey, LINK } from './nextStep.ts';

const base = { hasPhone: true, textBlocked: false, textExempt: false, quiet: false, signInHeld: false, hasEmail: true, emailBounced: false, emailOff: false, emailWording: true, allOff: false };

Deno.test('stage follows onboarding first, then the start time', () => {
  assertEquals(nextStage({ onboarded: false, startAt: 10, now: 99 }), 'onboarding');
  assertEquals(nextStage({ onboarded: true, startAt: 100, now: 99 }), 'before_start');
  assertEquals(nextStage({ onboarded: true, startAt: 100, now: 100 }), 'started');
  assertEquals(nextStage({ onboarded: true, startAt: null, now: 1 }), 'started');
});
Deno.test('every default wording carries the link once, in both languages', () => {
  for (const stage of ['onboarding', 'before_start', 'started'] as const) for (const lang of ['en', 'es'] as const) {
    const t = defaultStepText(stage, lang, { site: '5052 Palm Beach', city: 'West Palm Beach', address: '1 Main St', start: 'Sat Dec 12, 0600 EST', deadline: 'Fri Dec 11, 1800 EST', poc: 'Ana 555' });
    assertEquals(stepTextProblem(t), null);
  }
  const t = defaultStepText('onboarding', 'en', { site: '5052 Palm Beach', city: 'West Palm Beach', start: 'Sat Dec 12, 0600 EST' });
  assertEquals(t, "FRG: You're assigned to 5052 Palm Beach, West Palm Beach, starting Sat Dec 12, 0600 EST. Finish onboarding to keep your spot: {link}");
  assert(defaultStepText('before_start', 'en', { site: 'A', deadline: 'Fri 1800 EST' }).includes('Check in by Fri 1800 EST: {link}'));
  assert(defaultStepText('before_start', 'en', { site: 'A' }).includes('Confirm you got this: {link}'));
  assert(defaultStepText('started', 'es', { site: 'A' }).includes('registrar tu entrada'));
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
  assert(groupKey('started', 'en', 'a') !== groupKey('started', 'es', 'a'));
});
