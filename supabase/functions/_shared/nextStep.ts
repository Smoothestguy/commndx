// "Send next step" after staff assign someone to a site (no I/O here). Not onboarded: the onboarding link first.
// Onboarded: the day-one arrival link. The message carries the site, city, date and report time with its time zone
// and one personal link: never the street address and never a punch link (owner decision; arrival is not clock-in).
// Staff see and may edit the text; the link is filled in by the server only, at send time, so it is never shown to
// staff and each person gets only their own.
export type Stage = 'onboarding' | 'arrival';
export type StepLang = 'en' | 'es';
export const LINK = '{link}';
export const NEXT_STEP_MAX = 600;
export const STAGE_LABEL: Record<Stage, string> = {
  onboarding: 'Not onboarded: assignment + onboarding link (arrival link after they finish)',
  arrival: 'Onboarded: assignment + day-one arrival link',
};

/** Not onboarded gets the onboarding link first; everyone else gets the arrival link, whether or not the job has started. */
export function nextStage(o: { onboarded: boolean }): Stage {
  return o.onboarded ? 'arrival' : 'onboarding';
}

const short = (zone: string, at: number) => new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(at)).find((p) => p.type === 'timeZoneName')?.value ?? '';
/** "Sat Dec 12, 0600 EST": the date, military time and time zone at the site, in the person's language. */
export function whenLabel(at: number, zone: string, lang: StepLang): string {
  const day = new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(at)).replace(/,/g, '').replace(/\./g, '');
  const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at)).replace(':', '');
  return `${day}, ${time} ${short(zone, at)}`.trim();
}

export type StepFacts = { site: string; city?: string | null; start?: string | null };

/** The wording staff see first. It always carries {link}; an unknown fact is left out. No address, ever. */
export function defaultStepText(stage: Stage, lang: StepLang, f: StepFacts): string {
  const es = lang === 'es';
  const where = `${f.site}${f.city ? `, ${f.city}` : ''}`;
  if (stage === 'onboarding') {
    return es
      ? `FRG: Te asignamos a ${where}${f.start ? `, inicio ${f.start}` : ''}. Termina tu registro para conservar tu lugar: ${LINK}`
      : `FRG: You're assigned to ${where}${f.start ? `, starting ${f.start}` : ''}. Finish onboarding to keep your spot: ${LINK}`;
  }
  return es
    ? `FRG: Te asignamos a ${where}.${f.start ? ` Inicio: ${f.start}.` : ''} Tu enlace para avisar tu llegada: ${LINK}`
    : `FRG: You're assigned to ${where}.${f.start ? ` Report ${f.start}.` : ''} Your day-one arrival link: ${LINK}`;
}

/** Why an edited text cannot be sent, or null. The link placeholder must stay, exactly once. */
export function stepTextProblem(text: string): string | null {
  const t = text.trim();
  if (!t) return 'The message is empty.';
  if (t.length > NEXT_STEP_MAX) return `Keep the message under ${NEXT_STEP_MAX} characters.`;
  const n = t.split(LINK).length - 1;
  if (n === 0) return `Keep ${LINK} in the message: it becomes each person's own link.`;
  if (n > 1) return `Use ${LINK} only once.`;
  return null;
}
export const fillLink = (text: string, link: string) => text.trim().replace(LINK, link);
/** What is kept in message history: the wording without the private link. */
export const redactLink = (text: string) => text.trim().replace(LINK, '(private link omitted)');

export type ChannelInput = {
  hasPhone: boolean; textBlocked: boolean; textExempt: boolean; quiet: boolean;
  hasEmail: boolean; emailBounced: boolean; emailOff: boolean; emailWording: boolean; allOff: boolean;
};
/** Which channels a staff-pressed send may use for this person, and the one line shown before Send. */
export function stepChannels(i: ChannelInput): { text: boolean; email: boolean; line: string; notes: string[] } {
  const notes: string[] = [];
  let text = false, email = false;
  if (i.allOff) notes.push('turned off assignment messages');
  else {
    if (!i.hasPhone) notes.push('no phone on file');
    else if (i.textBlocked) notes.push('opted out of texts');
    else if (i.textExempt) notes.push('exempt from worker texts');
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
