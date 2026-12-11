import { INVITE_TAGS, type InviteTag } from "@/lib/inviteMessage";

/**
 * The message box shows plain words in brackets ("[First name]") instead of raw merge tags; the text is
 * stored and sent with the tags ({{first_name}}). These two functions convert between the two forms.
 */
export const TAG_WORDS: Record<InviteTag, string> = {
  first_name: "First name", location: "Location", position: "Position", pay: "Pay", distance: "Distance", link: "Link", project: "Project", start_date: "Start date",
};
const byWord = new Map(INVITE_TAGS.map((t) => [TAG_WORDS[t].toLowerCase(), t]));

export const toFriendly = (template: string) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => (TAG_WORDS[k as InviteTag] ? `[${TAG_WORDS[k as InviteTag]}]` : m));

export const toTags = (friendly: string) =>
  friendly.replace(/\[([^\]\[]{2,20})\]/g, (m, w: string) => { const t = byWord.get(w.trim().toLowerCase()); return t ? `{{${t}}}` : m; });

/** Inserts a field at the caret (or the end) and returns the new text plus where the caret should go. */
export function insertField(text: string, tag: InviteTag, start: number | null, end: number | null): { text: string; caret: number } {
  const word = `[${TAG_WORDS[tag]}]`;
  const s = start ?? text.length, e = end ?? s;
  const before = text.slice(0, s), after = text.slice(e);
  const pad = before && !/\s$/.test(before) ? " " : "";
  const next = `${before}${pad}${word}${after}`;
  return { text: next, caret: (before + pad + word).length };
}

/** Same merge fields in both languages; a translation that lost or invented one is not used. */
export function sameFields(a: string, b: string): boolean {
  const tags = (s: string) => [...new Set([...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))].sort().join(",");
  return tags(a) === tags(b);
}

export const maskedPhone = (last4: string | null | undefined) => (last4 ? `•••-•••-${last4}` : "No phone");
export const fullPhone = (digits: string) => (digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : digits);
