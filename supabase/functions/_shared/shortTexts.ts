// Short worker texts: one GSM-7 segment (160 characters or fewer) that links to the worker's page, where the
// full details are. Wording is plain ASCII plus GSM-7 letters only: an en dash or á/í/ó/ú would turn the text
// into a multi-part Unicode message, so the Spanish wording avoids those accents and uses a hyphen.
export type TextLang = 'en' | 'es';
export const TEXT_KEYS = ['opening', 'booked', 'checkin_open', 'last_call', 'unassigned', 'today', 'moved', 'cancelled', 'leave_by'] as const;
export type TextKey = typeof TEXT_KEYS[number];

export const SHORT_TEXTS: Record<TextKey, { name: string; when: string; en: string; es: string }> = {
  opening: { name: 'Opening near you', when: 'A new project opens near the worker (job openings must be switched on by them).',
    en: 'FRG: New project opening near you. Details: {link}', es: 'FRG: Nuevo proyecto cerca de ti. Detalles: {link}' },
  booked: { name: 'Booked', when: 'The worker is booked on a site.',
    en: "FRG: You're booked - {site_short}, {day} {date} {time} {tz}. Details: {link}", es: 'FRG: Ya tienes lugar - {site_short}, {day} {date} {time} {tz}. Detalles: {link}' },
  checkin_open: { name: 'Check-in open', when: 'Check-in opens, and again as the reminder.',
    en: 'FRG: Check in for {day} {date} {time} {tz} by {deadline}: {link}', es: 'FRG: Confirma tu asistencia para {day} {date} {time} {tz} antes de {deadline}: {link}' },
  last_call: { name: 'Last call', when: 'Final warning before the check-in deadline.',
    en: "FRG: Last call - check in by {deadline} or you'll be unassigned from the project: {link}", es: 'FRG: Ultimo aviso - confirma antes de {deadline} o quedas sin asignar del proyecto: {link}' },
  unassigned: { name: 'Unassigned from project', when: 'The check-in deadline passed with no check-in.',
    en: 'FRG: You were unassigned from {site_short} (no check-in). Want back in? {link}', es: 'FRG: Quedaste sin asignar de {site_short} (sin confirmar). Quieres volver? {link}' },
  today: { name: 'Day-of sign-in', when: 'The morning of a shift, to people who checked in.',
    en: 'FRG: Today {time} {tz}, {site_short}. Sign in when you arrive: {link}', es: 'FRG: Hoy {time} {tz}, {site_short}. Registra tu entrada al llegar: {link}' },
  moved: { name: 'Start date moved', when: "The site's start date changes.",
    en: 'FRG: {site_short} start moved to {day} {date} {time} {tz}. Re-confirm: {link}', es: 'FRG: {site_short} ahora inicia {day} {date} {time} {tz}. Confirma de nuevo: {link}' },
  cancelled: { name: 'Site cancelled', when: 'A site is cancelled before it starts.',
    en: 'FRG: {site_short} is cancelled. You are unassigned from the project. Details: {link}', es: 'FRG: {site_short} se cancelo. Quedas sin asignar del proyecto. Detalles: {link}' },
  leave_by: { name: 'Time to head out', when: 'Shortly before the time the worker should leave, once per shift, if they have not tapped Start route.',
    en: 'FRG: Time to head out for {site_short} - tap when you leave: {link}', es: 'FRG: Hora de salir a {site_short} - toca al salir: {link}' },
};

const GSM7 = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM7_EXT = '^{}\\[~]|€'; // each counts as two
/** Length in GSM-7 units, or null when a character is outside GSM-7. */
export function gsm7Length(text: string): number | null {
  let n = 0;
  for (const ch of text) { if (GSM7.includes(ch)) n += 1; else if (GSM7_EXT.includes(ch)) n += 2; else return null; }
  return n;
}
/** Makes free text (a site name) safe for one segment: common punctuation and accents become GSM-7 characters. */
export function toGsm7(s: string): string {
  return [...s.replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')]
    .map((ch) => (gsm7Length(ch) != null ? ch : ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
    .filter((ch) => gsm7Length(ch) != null).join('').replace(/\s+/g, ' ').trim();
}
export type TextVars = Partial<Record<'site_short' | 'day' | 'date' | 'time' | 'tz' | 'deadline' | 'link', string>>;

/** Fills a short text. The site name is shortened until the whole text fits one segment. */
export function renderShortText(key: TextKey, lang: TextLang, vars: TextVars, custom?: string | null): { text: string; length: number; ok: boolean } {
  const tpl = (custom && custom.trim()) || SHORT_TEXTS[key][lang];
  const base: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) base[k] = k === 'link' ? String(v ?? '') : toGsm7(String(v ?? ''));
  const fill = (site: string) => toGsm7Keep(tpl).replace(/\{(\w+)\}/g, (_m, k: string) => (k === 'site_short' ? site : base[k] ?? '')).replace(/ {2,}/g, ' ').trim();
  let site = base.site_short ?? '';
  let text = fill(site), len = gsm7Length(text);
  while (len != null && len > 160 && site.length > 8) { site = site.slice(0, -4).trimEnd(); text = fill(site.length < (base.site_short ?? '').length ? site.replace(/[\s,.-]+$/, '') : site); len = gsm7Length(text); }
  return { text, length: len ?? text.length, ok: len != null && len <= 160 };
}
// Template wording keeps its {fields}; only characters outside GSM-7 are replaced.
const toGsm7Keep = (tpl: string) => tpl.split(/(\{\w+\})/).map((part) => (/^\{\w+\}$/.test(part) ? part : [...part.replace(/[–—]/g, '-').replace(/[‘’]/g, "'")].map((ch) => (gsm7Length(ch) != null ? ch : ch.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))).filter((ch) => gsm7Length(ch) != null).join(''))).join('');

/** Problems with owner-edited wording, for Settings. */
export function shortTextProblems(key: TextKey, text: string): string[] {
  const out: string[] = [];
  if (!text.includes('{link}')) out.push('Keep {link} in the text.');
  if (gsm7Length(text.replace(/\{\w+\}/g, '')) == null) out.push('Use plain letters only (no emoji, long dashes or á í ó ú): other characters split the text into several parts.');
  const sample = renderShortText(key, 'en', { site_short: 'Palm Beach Traffic Barrier', day: 'Sat', date: 'Dec 12', time: '0600', tz: 'ET', deadline: 'Fri 6PM ET', link: 'https://fairfieldrg.com/confirm/' + 'x'.repeat(32) }, text);
  if (!sample.ok) out.push('Too long: with a typical site name and link this is over 160 characters.');
  return out;
}
