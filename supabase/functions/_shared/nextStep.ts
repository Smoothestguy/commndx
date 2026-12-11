// "Send next step" after staff assign someone to a site, and "Text site details" from a roster (no I/O here).
// Not onboarded: the onboarding link first. Onboarded: the assignment text from `siteText.ts` (site, shift, report
// time, directions link, on-site contact, confirmation link). The assignment text never carries the street address;
// the onboarding text does (owner decision, Dec 11 2026: there is no directions link before onboarding). Never a
// punch link (arrival is not clock-in). Staff see and may edit the text; {link} (onboarding, or the personal
// directions/arrival link) and {confirm} are filled in by the server only, at send time, so they are never shown to
// staff and each person gets only their own.
import { plainText, reportLabel } from './siteText.ts';
export type Stage = 'onboarding' | 'arrival';
export type StepLang = 'en' | 'es';
export const LINK = '{link}', CONFIRM = '{confirm}';
export const NEXT_STEP_MAX = 600;
export const STAGE_LABEL: Record<Stage, string> = {
  onboarding: 'Not onboarded: site details, address and onboarding link (confirmation text goes out when they finish)',
  arrival: 'Assignment confirmed: site, shift, report time and personal links',
};

/** Not onboarded gets the onboarding link first; everyone else gets the arrival link, whether or not the job has started. */
export function nextStage(o: { onboarded: boolean }): Stage {
  return o.onboarded ? 'arrival' : 'onboarding';
}

/** "Sat, Dec 12 at 7:00 AM ET": weekday, date, 12-hour time and short time zone at the site, in the person's language. */
export const whenLabel = (at: number, zone: string, lang: StepLang): string => reportLabel(at, zone, lang);

export type StepFacts = { site: string; when?: string | null; shift?: string | null; address?: string | null; contact?: string | null };
const STEP_LABELS: Record<StepLang, { head: string; site: string; when: string; shift: string; address: string; contact: string; finish: string }> = {
  en: { head: 'Fairfield Response Group - You are assigned', site: 'Site', when: 'Report', shift: 'Shift', address: 'Address', contact: 'On-site contact', finish: 'Finish onboarding to keep your spot' },
  es: { head: 'Fairfield Response Group - Asignacion', site: 'Sitio', when: 'Presentarse', shift: 'Turno', address: 'Direccion', contact: 'Contacto en sitio', finish: 'Termina tu registro para conservar tu lugar' },
};
/** The onboarding wording staff see first (the assignment text itself comes from `siteText.ts`). In order: site, report
 * date and time, the person's shift, the site's street address, the on-site contact, then the onboarding {link}.
 * Owner decision (Dec 11 2026): this one message carries the street address, because someone who is not onboarded has
 * no directions link yet. A line with nothing to say is left out; the contact and shift lines give way first if the
 * text would pass the limit. Never a punch link. */
export function defaultStepText(lang: StepLang, f: StepFacts): string {
  const L = STEP_LABELS[lang];
  const build = (o: { shift: boolean; contact: boolean }) => plainText([
    L.head, `${L.site}: ${f.site}`, f.when ? `${L.when}: ${f.when}` : '', o.shift && f.shift ? `${L.shift}: ${f.shift}` : '',
    f.address ? `${L.address}: ${f.address}` : '', o.contact && f.contact ? `${L.contact}: ${f.contact}` : '', `${L.finish}: ${LINK}`,
  ].filter(Boolean).join('\n'));
  for (const o of [{ shift: true, contact: true }, { shift: true, contact: false }, { shift: false, contact: false }]) { const t = build(o); if (t.length <= NEXT_STEP_MAX) return t; }
  return plainText([L.head, `${L.site}: ${f.site}`.slice(0, 120), f.when ? `${L.when}: ${f.when}` : '', f.address ? `${L.address}: ${f.address}`.slice(0, 220) : '', `${L.finish}: ${LINK}`].filter(Boolean).join('\n'));
}

/** Site street address on one line: "123 Main St, West Palm Beach, FL 33401". */
export const siteAddress = (l: { address?: string | null; city?: string | null; state?: string | null; zip?: string | null }) =>
  [l.address, [l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].map((v) => String(v ?? '').trim()).filter(Boolean).join(', ');

/** After someone who got the onboarding text finishes onboarding, their assignment text goes out on its own, once.
 * This decides what to do for one person at one site; all the facts are read by the caller. */
export type AfterOnboarding = { do: 'send' | 'hold' | 'skip' | 'wait'; why: string };
export function afterOnboardingStep(o: {
  onboardingTextAt: string; finishedAt: string | null; liveFrom: string; now: number; arrivalLogged: boolean; confirmationExists: boolean;
  onRoster: boolean; assignmentActive: boolean; siteClosed: boolean; projectClosed: boolean; testSite: boolean; quiet: boolean; canText: boolean; canEmail: boolean; blockedWhy?: string;
}): AfterOnboarding {
  if (!o.finishedAt) return { do: 'wait', why: 'still onboarding' };
  const done = Date.parse(o.finishedAt);
  if (done < Date.parse(o.onboardingTextAt)) return { do: 'skip', why: 'finished onboarding before the onboarding text' };
  if (done < Date.parse(o.liveFrom)) return { do: 'skip', why: 'finished before automatic follow-ups started' };
  if (o.now - done > AFTER_ONBOARDING_DAYS * 86400_000) return { do: 'skip', why: 'finished too long ago' };
  if (o.arrivalLogged || o.confirmationExists) return { do: 'skip', why: 'the assignment text was already sent' };
  if (o.testSite) return { do: 'skip', why: 'test site' };
  if (o.siteClosed) return { do: 'skip', why: 'site closed' };
  if (o.projectClosed) return { do: 'skip', why: 'project closed' };
  if (!o.onRoster) return { do: 'skip', why: 'no longer assigned to this site' };
  if (!o.assignmentActive) return { do: 'wait', why: 'assignment not active yet' };
  if (o.quiet) return { do: 'hold', why: 'quiet hours (9 PM-7 AM at the site): goes out at 7 AM' };
  if (!o.canText && !o.canEmail) return { do: 'skip', why: o.blockedWhy || 'cannot be texted or emailed' };
  return { do: 'send', why: '' };
}
export const AFTER_ONBOARDING_DAYS = 7;
/** Roster line for someone with no confirmation link yet. */
export function noConfirmationLabel(o: { onboardingSentTime?: string | null; onboarded?: boolean }): string {
  return o.onboardingSentTime && !o.onboarded ? `Onboarding link sent ${o.onboardingSentTime} · confirmation goes out when they finish` : 'No confirmation link sent';
}

const count = (t: string, token: string) => t.split(token).length - 1;
/** Why an edited text cannot be sent, or null. Onboarding must keep {link} once; the assignment text may leave a link out but never repeat one. */
export function stepTextProblem(text: string, stage: Stage = 'onboarding'): string | null {
  const t = text.trim();
  if (!t) return 'The message is empty.';
  if (t.length > NEXT_STEP_MAX) return `Keep the message under ${NEXT_STEP_MAX} characters.`;
  const n = count(t, LINK);
  if (stage === 'onboarding' && n === 0) return `Keep ${LINK} in the message: it becomes each person's own link.`;
  if (n > 1) return `Use ${LINK} only once.`;
  if (count(t, CONFIRM) > 1) return `Use ${CONFIRM} only once.`;
  if (stage === 'onboarding' && count(t, CONFIRM)) return `${CONFIRM} is only for people who finished onboarding.`;
  return null;
}
export const fillLink = (text: string, link: string, confirm = '') => text.trim().replace(LINK, link).replace(CONFIRM, confirm);
/** What is kept in message history: the wording without the private links. */
export const redactLink = (text: string) => text.trim().replace(LINK, '(private link omitted)').replace(CONFIRM, '(private link omitted)');

export type ChannelInput = {
  hasPhone: boolean; textBlocked: boolean; textExempt: boolean; quiet: boolean;
  hasEmail: boolean; emailBounced: boolean; emailOff: boolean; emailWording: boolean; allOff: boolean;
};
/** Which channels a staff-pressed send may use for this person, and the one line shown before Send.
 * Being exempt from automatic worker texts does not block a message staff chose to send. */
export function stepChannels(i: ChannelInput): { text: boolean; email: boolean; line: string; notes: string[] } {
  const notes: string[] = [];
  let text = false, email = false;
  if (i.allOff) notes.push('turned off assignment messages');
  else {
    if (!i.hasPhone) notes.push('no phone on file');
    else if (i.textBlocked) notes.push('opted out of texts');
    else if (i.quiet) notes.push('quiet hours (9 PM-7 AM at the site): no text now');
    else text = true;
    if (!i.hasEmail) notes.push('no email on file');
    else if (i.emailOff) notes.push('turned off email');
    else if (i.emailBounced) notes.push('email bounced');
    else if (!i.emailWording) notes.push('no email for this step');
    else email = true;
  }
  const line = text && email ? 'Will send by text and email' : text ? 'Will send by text' : email ? 'Will send by email' : `Not allowed (${notes.join('; ')})`;
  return { text, email, line, notes: text || email ? notes : [] };
}

/** People who would get the same wording share one preview. */
export function groupKey(stage: Stage, lang: StepLang, text: string): string {
  let h = 5381;
  for (const ch of `${stage}|${lang}|${text}`) h = ((h << 5) + h + ch.codePointAt(0)!) >>> 0;
  return `${stage}-${lang}-${h.toString(36)}`;
}
