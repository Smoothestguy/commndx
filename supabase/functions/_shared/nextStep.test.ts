import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { afterOnboardingStep, noConfirmationLabel, siteAddress, nextStage, defaultStepText, stepTextProblem, fillLink, redactLink, stepChannels, whenLabel, groupKey, LINK, CONFIRM } from './nextStep.ts';

const base = { hasPhone: true, textBlocked: false, textExempt: false, quiet: false, hasEmail: true, emailBounced: false, emailOff: false, emailWording: true, allOff: false };

Deno.test('not onboarded gets onboarding first; everyone else gets the arrival link', () => {
  assertEquals(nextStage({ onboarded: false }), 'onboarding');
  assertEquals(nextStage({ onboarded: true }), 'arrival');
});
Deno.test('onboarding wording: site, report time, shift, street address, contact, then the link; never a punch link', () => {
  const f = { site: '5052 Palm Beach', when: 'Sat, Dec 12 at 7:00 AM ET', shift: 'Day, 7:00 AM-7:00 PM ET', address: '100 Sample Rd, West Palm Beach, FL 33401', contact: 'Maria Lopez, (561) 555-0100' };
  for (const lang of ['en', 'es'] as const) {
    const t = defaultStepText(lang, f);
    assertEquals(stepTextProblem(t, 'onboarding'), null);
    assert(!/punch|check in|clock/i.test(t));
    assert(!t.includes(CONFIRM));
    const at = [f.site, f.when, f.shift, f.address, f.contact, LINK].map((v) => t.indexOf(v));
    assert(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])), `order in ${lang}: ${at}`);
    assert(!/[^\x00-\x7F]/.test(t), 'plain letters only');
  }
  const en = defaultStepText('en', f).split('\n');
  assertEquals(en, ['Fairfield Response Group - You are assigned', 'Site: 5052 Palm Beach', 'Report: Sat, Dec 12 at 7:00 AM ET', 'Shift: Day, 7:00 AM-7:00 PM ET',
    'Address: 100 Sample Rd, West Palm Beach, FL 33401', 'On-site contact: Maria Lopez, (561) 555-0100', 'Finish onboarding to keep your spot: {link}']);
  assert(defaultStepText('es', f).endsWith('Termina tu registro para conservar tu lugar: {link}'));
  // No shift and no valid contact: those lines are left out. A very long site still fits and keeps the link.
  assertEquals(defaultStepText('en', { site: 'A', address: '1 Main St' }).split('\n').length, 4);
  const long = defaultStepText('en', { ...f, site: 'S'.repeat(300), address: 'A'.repeat(300) });
  assert(long.length <= 600 && long.endsWith('{link}'));
  assertEquals(siteAddress({ address: '100 Sample Rd', city: 'West Palm Beach', state: 'FL', zip: '33401' }), '100 Sample Rd, West Palm Beach, FL 33401');
});
Deno.test('after onboarding: the assignment text goes out once, held in quiet hours, with every skip', () => {
  const now = Date.parse('2026-12-12T15:00:00Z');
  const base = { onboardingTextAt: '2026-12-12T12:00:00Z', finishedAt: '2026-12-12T14:00:00Z', liveFrom: '2026-12-11T22:30:00Z', now, arrivalLogged: false, confirmationExists: false,
    onRoster: true, assignmentActive: true, siteClosed: false, projectClosed: false, testSite: false, quiet: false, canText: true, canEmail: false };
  assertEquals(afterOnboardingStep(base).do, 'send');
  assertEquals(afterOnboardingStep({ ...base, finishedAt: null }).do, 'wait');
  assertEquals(afterOnboardingStep({ ...base, quiet: true }).do, 'hold');
  assertEquals(afterOnboardingStep({ ...base, quiet: true, canText: false }).do, 'hold');
  for (const patch of [{ arrivalLogged: true }, { confirmationExists: true }, { onRoster: false }, { siteClosed: true }, { projectClosed: true }, { testSite: true }, { canText: false },
    { finishedAt: '2026-12-12T11:00:00Z' }, { finishedAt: '2026-12-11T20:00:00Z', onboardingTextAt: '2026-12-11T19:00:00Z' }, { now: now + 8 * 86400_000 }]) {
    assertEquals(afterOnboardingStep({ ...base, ...patch }).do, 'skip', JSON.stringify(patch));
  }
  assertEquals(afterOnboardingStep({ ...base, canText: false, canEmail: true }).do, 'send');
  assertEquals(afterOnboardingStep({ ...base, assignmentActive: false }).do, 'wait');
});
Deno.test('roster line when no confirmation link was sent', () => {
  assertEquals(noConfirmationLabel({ onboardingSentTime: '1432', onboarded: false }), 'Onboarding link sent 1432 · confirmation goes out when they finish');
  assertEquals(noConfirmationLabel({ onboardingSentTime: '1432', onboarded: true }), 'No confirmation link sent');
  assertEquals(noConfirmationLabel({}), 'No confirmation link sent');
});
Deno.test('an edited text keeps each personal link at most once; onboarding must keep its link', () => {
  assert(stepTextProblem('Hello'));
  assertEquals(stepTextProblem('Hello', 'arrival'), null);
  assertEquals(stepTextProblem(`Directions: ${LINK}\nConfirm: ${CONFIRM}`, 'arrival'), null);
  assert(stepTextProblem(`a ${LINK} b ${LINK}`, 'arrival'));
  assert(stepTextProblem(`a ${CONFIRM} b ${CONFIRM}`, 'arrival'));
  assert(stepTextProblem(`a ${LINK} ${CONFIRM}`, 'onboarding'));
  assert(stepTextProblem('', 'arrival'));
  assert(stepTextProblem('x'.repeat(700) + LINK));
  assertEquals(fillLink('Go: {link} / {confirm}', 'https://x/y', 'https://x/z'), 'Go: https://x/y / https://x/z');
  assertEquals(redactLink('Go: {link} / {confirm}'), 'Go: (private link omitted) / (private link omitted)');
});
Deno.test('channels respect opt-out, quiet hours and preferences', () => {
  assertEquals(stepChannels(base).line, 'Will send by text and email');
  assertEquals(stepChannels({ ...base, textBlocked: true }).line, 'Will send by email');
  assertEquals(stepChannels({ ...base, quiet: true, hasEmail: false }).line, 'Not allowed (quiet hours (9 PM-7 AM at the site): no text now; no email on file)');
  assertEquals(stepChannels({ ...base, emailOff: true }).line, 'Will send by text');
  assertEquals(stepChannels({ ...base, textBlocked: true, hasEmail: false }).line, 'Not allowed (opted out of texts; no email on file)');
  const off = stepChannels({ ...base, allOff: true });
  assertEquals([off.text, off.email], [false, false]);
  // Exempt from automatic worker texts does not block a message staff chose to send.
  assertEquals(stepChannels({ ...base, emailWording: false, textExempt: true }).text, true);
});
Deno.test('date wording is site-local and translated', () => {
  const at = Date.parse('2026-12-12T11:00:00Z');
  assertEquals(whenLabel(at, 'America/New_York', 'en'), 'Sat, Dec 12 at 6:00 AM ET');
  assert(/^s[aá]b/i.test(whenLabel(at, 'America/New_York', 'es')));
  assert(groupKey('arrival', 'en', 'a') !== groupKey('arrival', 'es', 'a'));
});
