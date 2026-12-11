// "Send next step" after staff assign someone to a site, and "Text site details" from a roster (no I/O here).
// Not onboarded: the onboarding link first. Onboarded: the assignment text from `siteText.ts` (site, shift, report
// time, directions link, on-site contact, confirmation link). Never the street address and never a punch link
// (owner decision; arrival is not clock-in). Staff see and may edit the text; {link} (onboarding, or the personal
// directions/arrival link) and {confirm} are filled in by the server only, at send time, so they are never shown to
// staff and each person gets only their own.
import { reportLabel } from './siteText.ts';
export type Stage = 'onboarding' | 'arrival';
export type StepLang = 'en' | 'es';
export const LINK = '{link}', CONFIRM = '{confirm}';
export const NEXT_STEP_MAX = 600;
export const STAGE_LABEL: Record<Stage, string> = {
  onboarding: 'Not onboarded: assignment + onboarding link (arrival link after they finish)',
  arrival: 'Assignment confirmed: site, shift, report time and personal links',
};

/** Not onboarded gets the onboarding link first; everyone else gets the arrival link, whether or not the job has started. */
export function nextStage(o: { onboarded: boolean }): Stage {
  return o.onboarded ? 'arrival' : 'onboarding';
}

/** "Sat, Dec 12 at 7:00 AM ET": weekday, date, 12-hour time and short time zone at the site, in the person's language. */
export const whenLabel = (at: number, zone: string, lang: StepLang): string => reportLabel(at, zone, lang);

export type StepFacts = { site: string; city?: string | null; start?: string | null };

/** The onboarding wording staff see first (the assignment text itself comes from `siteText.ts`). It always carries {link}. No address, ever. */
export function defaultStepText(lang: StepLang, f: StepFacts): string {
  const where = `${f.site}${f.city ? `, ${f.city}` : ''}`;
  return lang === 'es'
    ? `FRG: Te asignamos a ${where}${f.start ? `, inicio ${f.start}` : ''}. Termina tu registro para conservar tu lugar: ${LINK}`
    : `FRG: You're assigned to ${where}${f.start ? `, starting ${f.start}` : ''}. Finish onboarding to keep your spot: ${LINK}`;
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
