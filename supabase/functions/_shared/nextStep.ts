// "Send next step" after staff assign someone to a site, and "Text site details" from a roster (no I/O here).
// Not onboarded: site details, their personal directions link and the onboarding link. Onboarded: the assignment text
// from `siteText.ts` (site, shift, report time, directions link, on-site contact, confirmation link). No message ever
// carries the street address (owner decision, Dec 12 2026): it stays behind the personal link and the phone code.
// Never a punch link (arrival is not clock-in). Staff see and may edit the text; {link} (onboarding, or the personal
// directions/arrival link), {directions} and {confirm} are filled in by the server only, at send time, so they are
// never shown to staff and each person gets only their own. Nothing here is sent automatically.
import { plainText, reportLabel } from './siteText.ts';
export type Stage = 'onboarding' | 'arrival';
export type StepLang = 'en' | 'es';
export const LINK = '{link}', CONFIRM = '{confirm}', DIRECTIONS = '{directions}';
export const NEXT_STEP_MAX = 600;
export const STAGE_LABEL: Record<Stage, string> = {
  onboarding: 'Not onboarded: site details, personal directions link and onboarding link',
  arrival: 'Assignment confirmed: site, shift, report time and personal links',
};

/** Not onboarded gets the onboarding link first; everyone else gets the arrival link, whether or not the job has started. */
export function nextStage(o: { onboarded: boolean }): Stage {
  return o.onboarded ? 'arrival' : 'onboarding';
}

/** "Sat, Dec 12 at 7:00 AM ET": weekday, date, 12-hour time and short time zone at the site, in the person's language. */
export const whenLabel = (at: number, zone: string, lang: StepLang): string => reportLabel(at, zone, lang);

export type StepFacts = { site: string; when?: string | null; shift?: string | null; directions?: boolean; contact?: string | null };
const STEP_LABELS: Record<StepLang, { head: string; site: string; when: string; shift: string; directions: string; contact: string; finish: string }> = {
  en: { head: 'Fairfield Response Group - You are assigned', site: 'Site', when: 'Report', shift: 'Shift', directions: 'Directions', contact: 'On-site contact', finish: 'Finish onboarding to keep your spot' },
  es: { head: 'Fairfield Response Group - Asignacion', site: 'Sitio', when: 'Presentarse', shift: 'Turno', directions: 'Como llegar', contact: 'Contacto en sitio', finish: 'Termina tu registro para conservar tu lugar' },
};
/** The onboarding wording staff see first (the assignment text itself comes from `siteText.ts`). In order: site, report
 * date and time, the person's shift, their personal directions link, the on-site contact, then the onboarding {link}.
 * No street address: it stays behind the personal link and the phone code, the same as for onboarded people. A line
 * with nothing to say is left out; the contact and shift lines give way first if the text would pass the limit. */
export function defaultStepText(lang: StepLang, f: StepFacts): string {
  const L = STEP_LABELS[lang];
  const build = (o: { shift: boolean; contact: boolean }) => plainText([
    L.head, `${L.site}: ${f.site}`, f.when ? `${L.when}: ${f.when}` : '', o.shift && f.shift ? `${L.shift}: ${f.shift}` : '',
    f.directions === false ? '' : `${L.directions}: ${DIRECTIONS}`, o.contact && f.contact ? `${L.contact}: ${f.contact}` : '', `${L.finish}: ${LINK}`,
  ].filter(Boolean).join('\n'));
  for (const o of [{ shift: true, contact: true }, { shift: true, contact: false }, { shift: false, contact: false }]) { const t = build(o); if (t.length <= NEXT_STEP_MAX) return t; }
  return plainText([L.head, `${L.site}: ${f.site}`.slice(0, 120), f.when ? `${L.when}: ${f.when}` : '', f.directions === false ? '' : `${L.directions}: ${DIRECTIONS}`, `${L.finish}: ${LINK}`].filter(Boolean).join('\n'));
}

/** Roster line for someone whose latest site text was the onboarding one. Nothing follows on its own: staff send the confirmation. */
export function noConfirmationLabel(o: { onboardingSentTime?: string | null; onboarded?: boolean }): string {
  if (!o.onboardingSentTime) return 'No confirmation link sent';
  return o.onboarded ? 'Onboarding done · send confirmation' : `Onboarding link sent ${o.onboardingSentTime}`;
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
  if (count(t, DIRECTIONS) > 1) return `Use ${DIRECTIONS} only once.`;
  if (stage === 'arrival' && count(t, DIRECTIONS)) return `Use ${LINK} for the directions link in this message.`;
  return null;
}
/** Puts each person's own links in. A directions line whose link could not be made is dropped rather than sent broken. */
export const fillLink = (text: string, link: string, confirm = '', directions = '') =>
  (directions ? text : text.split('\n').filter((l) => !l.includes(DIRECTIONS)).join('\n')).trim().replace(LINK, link).replace(CONFIRM, confirm).replace(DIRECTIONS, directions);
/** What is kept in message history: the wording without the private links. */
export const redactLink = (text: string) => [LINK, CONFIRM, DIRECTIONS].reduce((t, k) => t.replace(k, '(private link omitted)'), text.trim());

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

// One photo per text (MMS). Staff attach it in the send window; it is stored privately and sent as a short-lived link.
export const MEDIA_MAX_BYTES = 1_000_000;
export const MEDIA_LINK_SECONDS = 24 * 3600;
/** jpg or png by the file's own first bytes (never by the name or the type the browser claims). */
export function imageKind(b: Uint8Array): 'jpg' | 'png' | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  return null;
}
export const mediaPathFor = (staffId: string, id: string, kind: 'jpg' | 'png') => `outbound/${staffId}/${id}.${kind}`;
/** Only a photo this staff member uploaded through the send window can be attached. */
export function mediaPathOk(path: string, staffId: string): boolean {
  const m = /^outbound\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png)$/.exec(path);
  return !!m && m[1] === staffId;
}
