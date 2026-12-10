// Invite text templates and merge fields. Twin of supabase/functions/_shared/inviteMessage.ts (the sender) — keep both in sync.
export const INVITE_TAGS = ['first_name', 'project', 'position', 'pay', 'start_date', 'location', 'link'] as const;
export type InviteTag = typeof INVITE_TAGS[number];
export type InviteValues = Partial<Record<InviteTag, string | null | undefined>>;
export type InviteLang = 'en' | 'es';

export const DEFAULT_INVITE: Record<InviteLang, string> = {
  en: "Fairfield Response Group: Hi {{first_name}}, we're hiring {{position}} for {{project}}. Apply in about 90 seconds: {{link}} Reply STOP to opt out.",
  es: 'Fairfield Response Group: Hola {{first_name}}, estamos contratando {{position}} para {{project}}. Aplica en unos 90 segundos: {{link}} Responde STOP para no recibir mensajes.',
};

/** Fills {{tags}}; unknown tags are removed. A message without {{link}} gets the link on its own line. */
export function renderInvite(template: string, values: InviteValues): string {
  const hasLink = /\{\{\s*link\s*\}\}/.test(template);
  let out = template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => String(values[k as InviteTag] ?? ''));
  out = out.replace(/[ \t]{2,}/g, ' ').replace(/ ([,.!?;:])/g, '$1').trim();
  if (!hasLink && values.link) out = `${out}\n${values.link}`;
  return out;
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

export const HIDDEN_LABEL: Record<string, string> = {
  do_not_rehire: 'Do not rehire',
  opted_out: 'Opted out of texts (STOP)',
  no_mobile: 'No valid mobile number',
  on_project: 'Already assigned to this project',
  already_applied: 'Already applied to this posting',
  invited_recently: 'Invited to this posting in the last 7 days',
  duplicate_phone: 'Same number as another person on the list',
};
