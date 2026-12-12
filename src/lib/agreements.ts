import { gapFilled, type Gap, type GapKey, type ProfilePatch } from "@/lib/profileGaps";

/**
 * Agreements (owner Dec 12 2026, "lighter and quieter"): small plain rows under a thin divider, one per consent
 * (16px checkbox, short 12px label, "View" for the full legal text). No "Required" tags, no asterisks, no "Agree to all".
 * The Terms have no checkbox: one small line above the button says tapping it is the acceptance, and the tap records it.
 * Used by the worker assignment page's "A few details" card and the agency worker form's last step.
 * The full wording a person agrees to never changes here: it is shown, unchanged, behind "View".
 */
export type AgreementLang = "en" | "es";
export const AGREEMENT_TEXT = {
  en: { title: "Agreements", view: "View", close: "Close", need: "Tick this box to continue.",
    bio: "I consent to the identity photo (biometric)", sms: "Text me about work (optional)", projectText: "Project text messages", projectEmail: "Project emails" },
  es: { title: "Acuerdos", view: "Ver", close: "Cerrar", need: "Marca esta casilla para continuar.",
    bio: "Acepto la foto de identidad (biométrica)", sms: "Envíenme mensajes sobre trabajo (opcional)", projectText: "Mensajes de texto del proyecto", projectEmail: "Correos electrónicos del proyecto" },
} as const;

/** The one Terms line above the button. `action` is the button's own label; `formal` uses "usted" (agency form). */
export function termsLine(lang: AgreementLang, action: string, formal = false) {
  return lang === "es"
    ? { pre: `Al tocar ${action}, ${formal ? "acepta" : "aceptas"} los `, terms: "Términos de servicio", and: " y la ", privacy: "Política de privacidad", end: "." }
    : { pre: `By tapping ${action}, you agree to the `, terms: "Terms of Service", and: " and ", privacy: "Privacy Policy", end: "." };
}

export type AgreementCheck = { key: string; required?: boolean; checked: boolean };
/** The first required row that is not ticked, in the order shown. */
export const firstUnagreed = (rows: AgreementCheck[]) => rows.find((r) => r.required && !r.checked)?.key ?? null;

/** Never asked on the assignment page (owner Dec 12 2026): boot size, plus the items other pages already ask. */
export const DETAILS_NOT_ASKED: GapKey[] = ["boot_size", "availability", "email", "work_auth"];
export const detailsShown = (gaps: Gap[]) => gaps.filter((g) => !DETAILS_NOT_ASKED.includes(g.gap));
/** The face-photo consent is required when a photo is on file, is being taken now, or the photo itself is required. */
export function bioConsentRequired(gaps: Gap[], patch: ProfilePatch) {
  return gaps.some((g) => g.gap === "biometric_consent") || !!patch.photo_url || gaps.find((g) => g.gap === "photo")?.level === "required";
}
// Terms are not in this list: tapping the button is the acceptance, so they never block it.
const DETAIL_ORDER: GapKey[] = ["sex", "shirt_size", "zip", "photo", "biometric_consent"];
/** What still blocks "Save and continue" on the assignment page, in the order shown (details first, then agreements). */
export function detailsMissing(all: Gap[], patch: ProfilePatch): GapKey[] {
  const gaps = detailsShown(all), has = (k: GapKey) => gaps.some((g) => g.gap === k);
  return DETAIL_ORDER.filter((k) => {
    if (k === "biometric_consent") return (has("biometric_consent") || has("photo")) && bioConsentRequired(gaps, patch) && !patch.biometric_consent;
    if (k === "photo") return gaps.find((g) => g.gap === "photo")?.level === "required" && !patch.photo_url;
    return has(k) && !gapFilled(k, patch);
  });
}
