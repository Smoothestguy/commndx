// "Send next step" after staff assign someone to a site (no I/O here). What the person gets depends on where
// they stand: an onboarding link, the site details with their confirm/check-in link, or the site details with
// their punch link. Staff see and may edit the text; the personal link is filled in by the server only, at send
// time, so it is never shown to staff and each person gets only their own.
export type Stage = 'onboarding' | 'before_start' | 'started';
export type StepLang = 'en' | 'es';
export const LINK = '{link}';
export const NEXT_STEP_MAX = 600;
export const STAGE_LABEL: Record<Stage, string> = {
  onboarding: 'Not onboarded: assignment + onboarding link',
  before_start: 'Onboarded, before the start: site details + confirm link',
  started: 'Onboarded, job started: site details + punch link',
};

/** Not onboarded always gets the onboarding link; otherwise it depends on whether their first shift has begun. */
export function nextStage(o: { onboarded: boolean; startAt: number | null; now: number }): Stage {
  if (!o.onboarded) return 'onboarding';
  return o.startAt != null && o.now < o.startAt ? 'before_start' : 'started';
}

const short = (zone: string, at: number) => new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(at)).find((p) => p.type === 'timeZoneName')?.value ?? '';
/** "Sat Dec 12, 0600 EST": the date, military time and time zone at the site, in the person's language. */
export function whenLabel(at: number, zone: string, lang: StepLang): string {
  const day = new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(at)).replace(/,/g, '').replace(/\./g, '');
  const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at)).replace(':', '');
  return `${day}, ${time} ${short(zone, at)}`.trim();
}

export type StepFacts = { site: string; city?: string | null; address?: string | null; start?: string | null; deadline?: string | null; poc?: string | null };

/** The wording staff see first. It always carries {link}; unknown facts drop their line. */
export function defaultStepText(stage: Stage, lang: StepLang, f: StepFacts): string {
  const es = lang === 'es';
  if (stage === 'onboarding') {
    const where = `${f.site}${f.city ? `, ${f.city}` : ''}`;
    return es
      ? `FRG: Te asignamos a ${where}${f.start ? `, inicio ${f.start}` : ''}. Termina tu registro para conservar tu lugar: ${LINK}`
      : `FRG: You're assigned to ${where}${f.start ? `, starting ${f.start}` : ''}. Finish onboarding to keep your spot: ${LINK}`;
  }
  const lines = [es ? `FRG: Te asignamos a ${f.site}` : `FRG: You're assigned to ${f.site}`];
  if (f.address) lines.push(f.address);
  if (f.start && stage === 'before_start') lines.push(es ? `Inicio: ${f.start}` : `Report: ${f.start}`);
  if (f.poc) lines.push(es ? `Contacto: ${f.poc}` : `POC: ${f.poc}`);
  if (stage === 'before_start') {
    lines.push(f.deadline
      ? (es ? `Confirma tu asistencia antes de ${f.deadline}: ${LINK}` : `Check in by ${f.deadline}: ${LINK}`)
      : (es ? `Confirma que lo recibiste: ${LINK}` : `Confirm you got this: ${LINK}`));
  } else {
    lines.push(es ? `Al llegar, toca para registrar tu entrada: ${LINK}` : `When you arrive, tap to check in: ${LINK}`);
    lines.push(es ? 'Toca de nuevo al salir.' : 'Tap again when you leave to check out.');
  }
  return lines.join('\n');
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
  hasPhone: boolean; textBlocked: boolean; textExempt: boolean; quiet: boolean; signInHeld: boolean;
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
    else if (i.signInHeld) notes.push('has not checked in for the first day');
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
