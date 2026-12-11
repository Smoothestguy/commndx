// The assignment text ("Text site details" and "Send next step"), no I/O: wording, merge fields, time and date
// wording, who is skipped and the roster status labels. Shared by the server, the app and the tests.
// Owner rules: no street address (only the onboarding-stage text in nextStep.ts carries it) and no punch link; one personal directions (arrival) link; 12-hour times with a
// short time zone (ET/CT); Spanish without accented letters; "unassigned from project", never "demobilized".
export type TextLang = 'en' | 'es';
export type ShiftKey = 'day' | 'night';
export type ShiftOption = { key: ShiftKey; start: string; end: string };

export const SITE_TEXT_CATEGORY = 'site_assignment', SITE_TEXT_NAME = 'sms', SITE_TEXT_MAX = 600;
export const SITE_TEXT_TOKENS = ['site', 'shift', 'report', 'directions', 'contact', 'confirm'] as const;
export type SiteTextToken = typeof SITE_TEXT_TOKENS[number];
export const SITE_TEXT_TOKEN_HELP: Record<SiteTextToken, string> = {
  site: 'site name', shift: 'shift with start and end', report: 'report day and time', directions: "the person's own directions link",
  contact: 'on-site contact name and phone', confirm: "the person's own confirmation link",
};
export const SITE_TEXT_DEFAULT: Record<TextLang, string> = {
  en: ['Fairfield Response Group - Assignment confirmed', 'Site: {site}', 'Shift: {shift}', 'Report: {report}', 'Directions: {directions}',
    'On-site contact: {contact}', 'Please confirm: {confirm}', 'Questions: (855) 501-5395. Reply STOP to opt out.'].join('\n'),
  es: ['Fairfield Response Group - Asignacion confirmada', 'Sitio: {site}', 'Turno: {shift}', 'Presentarse: {report}', 'Como llegar: {directions}',
    'Contacto en sitio: {contact}', 'Confirme aqui: {confirm}', 'Preguntas: (855) 501-5395. Responda STOP para no recibir mensajes.'].join('\n'),
};
/** The owner's saved wording when there is one, otherwise the built-in wording. */
export function siteTextTemplate(saved: { content_en?: string | null; content_es?: string | null } | null | undefined, lang: TextLang): string {
  const own = (lang === 'es' ? saved?.content_es : saved?.content_en)?.trim();
  return own || SITE_TEXT_DEFAULT[lang];
}
export function siteTemplateProblem(text: string): string | null {
  const t = text.trim();
  if (!t) return 'The message is empty.';
  if (t.length > SITE_TEXT_MAX) return `Keep the message under ${SITE_TEXT_MAX} characters.`;
  for (const k of ['directions', 'confirm'] as const) if (t.split(`{${k}}`).length > 2) return `Use {${k}} only once.`;
  return null;
}

/** Plain letters only, so a text stays in the short SMS alphabet: no accents, no long dashes, no curly quotes. */
export function plainText(s: string): string {
  return s.replace(/ñ/g, '\u0001').replace(/Ñ/g, '\u0002').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'ñ').replace(/\u0002/g, 'Ñ')
    .replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, '...').replace(/\u00a0/g, ' ');
}

/** "ET", "CT", "MT", "PT": the short zone people say, never "America/New_York". */
export function tzShort(zone: string, at: number): string {
  const raw = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(at)).find((p) => p.type === 'timeZoneName')?.value ?? '';
  return raw.replace(/^([A-Z]{1,3})[SD]T$/, '$1T');
}
/** "7:00 AM" at the site. */
export const clock12 = (at: number, zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(at)).replace(/\u202f/g, ' ');
/** "07:00" or "19:00:00" -> "7:00 AM" / "7:00 PM". */
export function time12(hhmm: string): string {
  const [h, m] = String(hhmm).split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h % 24 < 12 ? 'AM' : 'PM'}`;
}
/** "Sat, Dec 12" / "sab, 12 dic": always with the weekday. */
export function dayLabel(at: number, zone: string, lang: TextLang): string {
  const parts = new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).formatToParts(new Date(at));
  const v = (k: string) => (parts.find((p) => p.type === k)?.value ?? '').replace(/\./g, '');
  return plainText(lang === 'es' ? `${v('weekday')}, ${v('day')} ${v('month')}` : `${v('weekday')}, ${v('month')} ${v('day')}`);
}
/** "Sat, Dec 12 at 7:00 AM ET" / "sab, 12 dic a las 7:00 AM ET". */
export const reportLabel = (at: number, zone: string, lang: TextLang) => `${dayLabel(at, zone, lang)} ${lang === 'es' ? 'a las' : 'at'} ${clock12(at, zone)} ${tzShort(zone, at)}`.trim();

const SHIFT_NAME: Record<TextLang, Record<ShiftKey, string>> = { en: { day: 'Day', night: 'Night' }, es: { day: 'Dia', night: 'Noche' } };
export const CHOOSE_SHIFT: Record<TextLang, string> = { en: 'Choose your shift when you confirm', es: 'Elija su turno al confirmar' };
/** "Day, 7:00 AM-7:00 PM" for staff pickers. */
export const shiftName = (s: ShiftOption, lang: TextLang = 'en') => `${SHIFT_NAME[lang][s.key]}, ${time12(s.start)}-${time12(s.end)}`;
/** The person's shift from their own choice; one-shift sites are always Day; two shifts and no choice is null. */
export function personShift(choice: string | null | undefined, shifts: ShiftOption[]): ShiftOption | null {
  if (shifts.length < 2) return shifts[0] ?? null;
  return shifts.find((s) => s.key === choice) ?? null;
}
/** "Day, 7:00 AM-7:00 PM ET", or "Choose your shift when you confirm" when the site has two shifts and none is set. */
export function shiftLine(shift: ShiftOption | null, zone: string, at: number, lang: TextLang): string {
  return shift ? `${shiftName(shift, lang)} ${tzShort(zone, at)}`.trim() : CHOOSE_SHIFT[lang];
}

const digits = (v: string | null | undefined) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 11 && d.startsWith('1') ? d.slice(1) : d; };
/** Why the on-site contact cannot be used, or null. A contact needs a real 10-digit phone. */
export function pocProblem(name: string | null | undefined, phone: string | null | undefined): 'missing' | 'bad_phone' | null {
  if (digits(phone).length === 10) return null;
  return !String(name ?? '').trim() && !String(phone ?? '').trim() ? 'missing' : 'bad_phone';
}
/** "Maria Lopez, (561) 555-0100", or '' when there is no usable phone (the line is then left out). */
export function contactLine(name: string | null | undefined, phone: string | null | undefined): string {
  if (pocProblem(name, phone)) return '';
  const d = digits(phone), n = String(name ?? '').trim();
  return `${n ? `${n}, ` : ''}(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** Fills the wording. A line whose field has no value is left out, so nothing reads "Contact: ". */
export function renderSiteText(template: string, values: Partial<Record<SiteTextToken, string | null | undefined>>): string {
  const out: string[] = [];
  for (const line of template.replace(/\r/g, '').split('\n')) {
    let text = line, drop = false;
    for (const k of SITE_TEXT_TOKENS) {
      if (!text.includes(`{${k}}`)) continue;
      const v = String(values[k] ?? '').trim();
      if (!v) { drop = true; break; }
      text = text.split(`{${k}}`).join(v);
    }
    if (!drop) out.push(text);
  }
  return plainText(out.join('\n').replace(/\n{3,}/g, '\n\n').trim());
}

/** The only reasons a staff-pressed site text skips someone. Being before the start date never blocks: that is when it goes out. */
export function siteTextSkipReason(o: { onRoster: boolean; unassignedFromProject: boolean }): string | null {
  if (o.unassignedFromProject) return 'unassigned from project';
  if (!o.onRoster) return "not on this site's roster";
  return null;
}
export const ROSTER_STATUS = { pending: 'Pending onboarding', before_start: 'Assigned – before start', active: 'Active', unassigned: 'Unassigned from project (available)' } as const;
export type RosterStatusKey = keyof typeof ROSTER_STATUS;
/** One status per person on a site roster. `today` and `startDate` are site-local YYYY-MM-DD. */
export function rosterStatus(o: { status: string | null | undefined; unassignedFromProject?: boolean; today: string; startDate?: string | null }): RosterStatusKey {
  if (o.unassignedFromProject || (o.status !== 'active' && o.status !== 'pending')) return 'unassigned';
  if (o.status === 'pending') return 'pending';
  return o.startDate && o.today < o.startDate ? 'before_start' : 'active';
}
