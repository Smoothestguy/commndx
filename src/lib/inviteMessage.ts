// Invite text templates and merge fields. Twin of supabase/functions/_shared/inviteMessage.ts (the sender) — keep both in sync.
export const INVITE_TAGS = ['first_name', 'location', 'position', 'pay', 'distance', 'link', 'project', 'start_date'] as const;
export type InviteTag = typeof INVITE_TAGS[number];
export type InviteValues = Partial<Record<InviteTag, string | null | undefined>>;
export type InviteLang = 'en' | 'es';

/** "Close" means the text may mention the distance. Farther or unknown: the sentence is left out. */
export const CLOSE_MILES = 25;
/** Stand-in with the same length as a real personal link code, so previews count characters exactly. */
export const LINK_PLACEHOLDER_CODE = 'XXXXXXXX';

// Both defaults stay inside one 160-character text for a normal name, city and position, and use only
// letters every phone carrier counts as plain text (no accents that would triple the cost).
export const DEFAULT_INVITE: Record<InviteLang, string> = {
  en: 'Hi {{first_name}}, new Fairfield work in {{location}}: {{position}}, {{pay}}. {{distance}} Tap to apply: {{link}} Reply STOP to opt out',
  es: 'Hola {{first_name}}, Fairfield tiene trabajo en {{location}}: {{position}}, {{pay}}. {{distance}} Aplica: {{link}} Responde STOP para salir',
};

const FOLD: Record<string, string> = {
  'á': 'a', 'í': 'i', 'ó': 'o', 'ú': 'u', 'Á': 'A', 'Í': 'I', 'Ó': 'O', 'Ú': 'U', 'â': 'a', 'ê': 'e', 'î': 'i', 'ô': 'o', 'û': 'u', 'ç': 'c',
  '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '\u00a0': ' ', '\u200b': '', '•': '-',
};
/** Swaps look-alike characters that would force the expensive 70-character encoding (María → Maria). é, ñ and ü are plain already. */
export const gsmFold = (text: string): string => text.replace(/[áíóúÁÍÓÚâêîôûç‘’“”–—…\u00a0\u200b•]/g, (ch) => FOLD[ch] ?? ch);

/** Fills {{tags}}; unknown tags are removed and an empty field leaves no stray comma or word. A message without {{link}} gets the link on its own line. */
export function renderInvite(template: string, values: InviteValues): string {
  const hasLink = /\{\{\s*link\s*\}\}/.test(template);
  let tpl = template;
  if (!values.location) tpl = tpl.replace(/\s+(in|en|at)\s+\{\{\s*location\s*\}\}/i, '');
  let out = tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => String(values[k as InviteTag] ?? ''));
  out = out.replace(/[ \t]{2,}/g, ' ').replace(/ ([,.!?;:])/g, '$1').replace(/,\s*([.!?;:])/g, '$1').replace(/([.!?:])\s*\./g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
  if (!hasLink && values.link) out = `${out}\n${values.link}`;
  return gsmFold(out);
}

/** Tags used in a template that are not known merge fields (typos staff should fix before sending). */
export const unknownTags = (template: string): string[] =>
  [...new Set([...template.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).filter((k) => !(INVITE_TAGS as readonly string[]).includes(k)))];

const GSM = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXT = '^{}\\[~]|€';
/** Character and segment count the way carriers bill: 160/153 for plain text, 70/67 once any other character appears. */
export function smsSegments(text: string): { chars: number; segments: number; unicode: boolean } {
  let units = 0, unicode = false;
  for (const ch of text) {
    if (GSM.includes(ch)) units += 1;
    else if (GSM_EXT.includes(ch)) units += 2;
    else { unicode = true; break; }
  }
  if (unicode) { const n = text.length; return { chars: n, segments: n <= 70 ? (n ? 1 : 0) : Math.ceil(n / 67), unicode }; }
  return { chars: units, segments: units <= 160 ? (units ? 1 : 0) : Math.ceil(units / 153), unicode };
}

/** Where an application came from when the invite link is used (Phase 4 source tags). */
export const inviteSource = (kind: 'worker' | 'applicant', onBench: boolean): 'recall' | 'past_workers' | 'nearby' =>
  kind === 'applicant' ? 'nearby' : onBench ? 'recall' : 'past_workers';

export const payText = (pay: number | null | undefined): string => (pay == null ? '' : `$${Number(pay) % 1 === 0 ? Number(pay) : Number(pay).toFixed(2)}/hr`);

export function startText(startAt: string | null | undefined, lang: InviteLang): string {
  if (!startAt) return '';
  const d = new Date(startAt);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' }).format(d);
}

/** The position a text names. Never the posting title: with no single position it says "several positions". */
export const positionText = (label: string | null | undefined, lang: InviteLang): string =>
  (label ?? '').trim() || (lang === 'es' ? 'varios puestos' : 'several positions');

/** "8 mi from you." only for people within CLOSE_MILES of a job that has its own map point; otherwise nothing. */
export function distanceText(miles: number | string | null | undefined, exact: boolean, lang: InviteLang): string {
  if (!exact || miles == null || miles === '') return '';
  const m = Number(miles);
  if (!Number.isFinite(m) || m < 0 || m > CLOSE_MILES) return '';
  const n = Math.max(1, Math.round(m));
  return lang === 'es' ? `A ${n} mi de ti.` : `${n} mi from you.`;
}

const STATES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH',
  'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR',
  pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
};
const ABBR = new Set(Object.values(STATES));
const NAME_OF: Record<string, string> = Object.fromEntries(Object.entries(STATES).map(([name, ab]) => [ab, name.replace(/\b\w/g, (c) => c.toUpperCase())]));
const stateOf = (s: string): string | null => { const t = s.trim(); return ABBR.has(t.toUpperCase()) && t.length === 2 ? t.toUpperCase() : STATES[t.toLowerCase()] ?? null; };
const STREET = /^\d+\s+.*?\b(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|pkwy|parkway|hwy|highway|way|ct|court|pl|place|cir|circle|trl|trail)\b\.?,?\s*/i;
const tidyCity = (s: string) => { const c = s.replace(/\s+/g, ' ').trim(); return c && c === c.toLowerCase() ? c.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()) : c; };

/**
 * "City, ST" for a text: never the street or ZIP. Reads the job's address when it names a state; otherwise falls
 * back to the project's city and state, and to the state's name alone when no city is known.
 */
export function cityState(address: string | null | undefined, projectCity?: string | null, projectState?: string | null): string {
  const raw = String(address ?? '').replace(/\b(united states|usa)\b\.?/gi, ' ').replace(/\b\d{5}(-\d{4})?\b/g, ' ').replace(/\s+/g, ' ').trim().replace(/[\s,]+$/, '');
  if (raw) {
    // The state is the last word(s): "…, FL", "… Florida", "… New Mexico".
    const m = raw.match(/^(.*?)[\s,]+([A-Za-z]{2}|[A-Za-z]+(?: [A-Za-z]+)?)$/);
    const whole = stateOf(raw);
    if (whole) return NAME_OF[whole];
    let st: string | null = null, before = '';
    if (m) {
      st = stateOf(m[2]);
      before = m[1];
      if (!st) { const one = m[2].split(' ').pop()!; st = stateOf(one); if (st) before = raw.slice(0, raw.length - one.length); }
    }
    if (st) {
      const parts = before.split(',').map((p) => p.trim()).filter(Boolean);
      while (parts.length && stateOf(parts[parts.length - 1])) parts.pop();
      const city = tidyCity((parts.pop() ?? '').replace(STREET, ''));
      return city && !/^\d/.test(city) ? `${city}, ${st}` : NAME_OF[st];
    }
  }
  const pCity = String(projectCity ?? '').trim(), pState = stateOf(String(projectState ?? ''));
  const cityAsState = stateOf(pCity);
  if (pCity && !cityAsState && !/[,/]/.test(pCity)) return pState ? `${tidyCity(pCity)}, ${pState}` : tidyCity(pCity);
  const only = pState ?? cityAsState;
  return only ? NAME_OF[only] : '';
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
/** 8-character personal link code (about 46 bits); only its hash is ever stored. */
export function newInviteCode(): string {
  let out = '';
  while (out.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 224 && out.length < 8) out += CODE_ALPHABET[b % 56];
    }
  }
  return out;
}
export const INVITE_CODE_RE = /^[A-Za-z0-9]{8}$/;
/** Short personal link as it appears in the text: fairfieldrg.com/i/Ab3dE5gH */
export const shortLink = (site: string, code: string) => `${site.replace(/^https?:\/\//, '').replace(/\/$/, '')}/i/${code}`;

export const HIDDEN_LABEL: Record<string, string> = {
  do_not_rehire: 'Do not rehire',
  opted_out: 'Opted out of texts (STOP)',
  no_mobile: 'No valid mobile number',
  on_project: 'Already assigned to this project',
  already_applied: 'Already applied to this posting',
  invited_recently: 'Invited to this posting in the last 7 days',
  duplicate_phone: 'Same number as another person on the list',
  duplicate_batch: 'Already handled by this Send',
};
