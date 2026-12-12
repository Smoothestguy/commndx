import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { imageKind, mediaPathOk, mediaPathFor, MEDIA_MAX_BYTES, MEDIA_LINK_SECONDS } from './nextStep.ts';
import { noConfirmationLabel, nextStage, defaultStepText, stepTextProblem, fillLink, redactLink, stepChannels, whenLabel, groupKey, LINK, CONFIRM, DIRECTIONS } from './nextStep.ts';

const base = { hasPhone: true, textBlocked: false, textExempt: false, quiet: false, hasEmail: true, emailBounced: false, emailOff: false, emailWording: true, allOff: false };

Deno.test('not onboarded gets onboarding first; everyone else gets the arrival link', () => {
  assertEquals(nextStage({ onboarded: false }), 'onboarding');
  assertEquals(nextStage({ onboarded: true }), 'arrival');
});
Deno.test('onboarding wording: site, report time, shift, directions link, contact, then the link; never an address or punch link', () => {
  const f = { site: '5052 Palm Beach', when: 'Sat, Dec 12 at 7:00 AM ET', shift: 'Day, 7:00 AM-7:00 PM ET', contact: 'Maria Lopez, (561) 555-0100' };
  for (const lang of ['en', 'es'] as const) {
    const t = defaultStepText(lang, f);
    assertEquals(stepTextProblem(t, 'onboarding'), null);
    assert(!/punch|check in|clock|address|direccion/i.test(t));
    assert(!t.includes(CONFIRM));
    const at = [f.site, f.when, f.shift, DIRECTIONS, f.contact, LINK].map((v) => t.indexOf(v));
    assert(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])), `order in ${lang}: ${at}`);
    assert(!/[^\x00-\x7F]/.test(t), 'plain letters only');
  }
  const en = defaultStepText('en', f).split('\n');
  assertEquals(en, ['Fairfield Response Group - You are assigned', 'Site: 5052 Palm Beach', 'Report: Sat, Dec 12 at 7:00 AM ET', 'Shift: Day, 7:00 AM-7:00 PM ET',
    'Directions: {directions}', 'On-site contact: Maria Lopez, (561) 555-0100', 'Finish onboarding to keep your spot: {link}']);
  assert(defaultStepText('es', f).endsWith('Termina tu registro para conservar tu lugar: {link}'));
  assert(defaultStepText('es', f).includes('Como llegar: {directions}'));
  // No shift and no valid contact: those lines are left out. A very long site still fits and keeps both links.
  assertEquals(defaultStepText('en', { site: 'A' }).split('\n').length, 4);
  assertEquals(defaultStepText('en', { site: 'A', directions: false }).split('\n').length, 3);
  const long = defaultStepText('en', { ...f, site: 'S'.repeat(700) });
  assert(long.length <= 600 && long.endsWith('{link}') && long.includes(DIRECTIONS));
});
Deno.test('roster line after the onboarding text: nothing goes out on its own', () => {
  assertEquals(noConfirmationLabel({ onboardingSentTime: '1432', onboarded: false }), 'Onboarding link sent 1432');
  assertEquals(noConfirmationLabel({ onboardingSentTime: '1432', onboarded: true }), 'Onboarding done · send confirmation');
  assertEquals(noConfirmationLabel({}), 'No confirmation link sent');
});
Deno.test('the directions link: once, onboarding text only, and its line is dropped when the link could not be made', () => {
  const t = `Site: A\nDirections: ${DIRECTIONS}\nFinish: ${LINK}`;
  assertEquals(stepTextProblem(t, 'onboarding'), null);
  assert(stepTextProblem(`${t} ${DIRECTIONS}`, 'onboarding'));
  assert(stepTextProblem(`x ${DIRECTIONS}`, 'arrival'));
  assertEquals(fillLink(t, 'https://x/o', '', 'https://x/a'), 'Site: A\nDirections: https://x/a\nFinish: https://x/o');
  assertEquals(fillLink(t, 'https://x/o'), 'Site: A\nFinish: https://x/o');
  assertEquals(redactLink(t), 'Site: A\nDirections: (private link omitted)\nFinish: (private link omitted)');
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

Deno.test('photo on a text: only jpg/png by content, only the sender\'s own upload, under 1 MB, link lasts about 24 hours', () => {
  assertEquals(imageKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0])), 'jpg');
  assertEquals(imageKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'png');
  assertEquals(imageKind(new TextEncoder().encode('<svg onload=alert(1)>')), null);
  const me = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222', id = '33333333-3333-4333-8333-333333333333';
  assert(mediaPathOk(mediaPathFor(me, id, 'jpg'), me));
  assert(!mediaPathOk(mediaPathFor(other, id, 'jpg'), me));
  assert(!mediaPathOk(`${id}/SM123_0.jpg`, me)); // a photo a worker texted in is never re-sent
  assert(!mediaPathOk(`outbound/${me}/../${id}.jpg`, me));
  assertEquals(MEDIA_MAX_BYTES, 1_000_000);
  assertEquals(MEDIA_LINK_SECONDS, 86400);
});
