// Onboarding progress saved on the server. Pure helpers: what may go into the plain saved answers, which sensitive
// values are complete enough to send for encryption, and how a saved value counts toward a step. No I/O.
export const DRAFT_SENSITIVE_KEYS = ["ssn_full", "itin", "bank_routing_number", "bank_account_number", "tax_ein", "date_of_birth", "direct_deposit_signature", "w9_signature", "ica_signature"] as const;

export type DraftSecretKey = "dob" | "ssn" | "itin" | "routing" | "account" | "ein";
export type DraftSignatureKey = "dd" | "w9" | "ica";
/** Last four digits of each sensitive value held on the server; the full value never comes back. */
export type DraftSaved = Partial<Record<Exclude<DraftSecretKey, "dob">, string>>;
/** When each signature was saved on the server. */
export type DraftSigned = Partial<Record<DraftSignatureKey, string>>;

type Form = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The plain answers: everything except SSN/ITIN/bank/EIN/date of birth and signatures. */
export function draftAnswers(form: Form, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = { ...form, ...extra };
  for (const k of DRAFT_SENSITIVE_KEYS) delete out[k];
  return out;
}

const COMPLETE: Record<DraftSecretKey, (v: string) => boolean> = {
  dob: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v),
  ssn: (v) => /^\d{9}$/.test(v),
  itin: (v) => /^9\d{8}$/.test(v),
  routing: (v) => /^\d{9}$/.test(v),
  account: (v) => /^\d{4,17}$/.test(v),
  ein: (v) => /^[0-9-]{9,11}$/.test(v),
};
const FIELD: Record<DraftSecretKey, string> = { dob: "date_of_birth", ssn: "ssn_full", itin: "itin", routing: "bank_routing_number", account: "bank_account_number", ein: "tax_ein" };

/** Sensitive values typed in full; half-typed numbers are never sent. */
export function draftSecrets(form: Form): Partial<Record<DraftSecretKey, string>> {
  const out: Partial<Record<DraftSecretKey, string>> = {};
  for (const k of Object.keys(FIELD) as DraftSecretKey[]) { const v = str(form[FIELD[k]]).trim(); if (COMPLETE[k](v)) out[k] = v; }
  return out;
}
export function draftSignatures(form: Form): Partial<Record<DraftSignatureKey, string>> {
  const out: Partial<Record<DraftSignatureKey, string>> = {};
  const map: Record<DraftSignatureKey, string> = { dd: "direct_deposit_signature", w9: "w9_signature", ica: "ica_signature" };
  for (const k of Object.keys(map) as DraftSignatureKey[]) { const v = str(form[map[k]]); if (v.startsWith("data:image/")) out[k] = v; }
  return out;
}
/** Only the entries that differ from what was last sent. */
export function changedOnly<K extends string>(next: Partial<Record<K, string>>, sent: Partial<Record<K, string>>): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const k of Object.keys(next) as K[]) if (next[k] !== sent[k]) out[k] = next[k];
  return out;
}

/** A sensitive field counts as filled when it is typed in full, or left empty while a saved value exists. */
export const filledOrSaved = (typed: string | null | undefined, complete: boolean, saved: string | undefined) => complete || (!str(typed) && !!saved);

/** Which saved values the final submit should use: only those the worker left empty and that still apply. */
export function savedToUse(form: Form, saved: DraftSaved, signed: DraftSigned): string[] {
  const out: string[] = [];
  const itinPath = form.citizenship_status === "non_us_citizen" && form.immigration_status === "other";
  if (!str(form.ssn_full) && saved.ssn && !itinPath) out.push("ssn");
  if (!str(form.itin) && saved.itin && itinPath) out.push("itin");
  if (!str(form.bank_routing_number) && saved.routing) out.push("routing");
  if (!str(form.bank_account_number) && saved.account) out.push("account");
  if (!str(form.tax_ein) && saved.ein && str(form.tax_classification) && form.tax_classification !== "individual") out.push("ein");
  if (!str(form.direct_deposit_signature) && signed.dd) out.push("dd");
  if (!str(form.w9_signature) && signed.w9) out.push("w9");
  if (!str(form.ica_signature) && signed.ica) out.push("ica");
  return out;
}

/** "Saved 2:14 PM" today, "Saved Dec 11, 2:14 PM" otherwise. */
export function savedLabel(iso: string | null | undefined, lang: "en" | "es", now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const locale = lang === "es" ? "es-US" : "en-US";
  const time = d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const day = d.toDateString() === now.toDateString() ? "" : `${d.toLocaleDateString(locale, { month: "short", day: "numeric" })}, `;
  return `${lang === "es" ? "Guardado" : "Saved"} ${day}${time}`;
}
