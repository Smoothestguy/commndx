import { gapFilled, type Gap, type GapKey, type ProfilePatch } from "@/lib/profileGaps";

/**
 * Agreements: every consent is one row (checkbox, short title, "View" for the full legal text) inside one box, with
 * "Agree to all" on top. Used by the worker assignment page's "A few details" card and the agency worker form's last step.
 * The full wording a person agrees to never changes here: it is shown, unchanged, behind "View".
 */
export type AgreementLang = "en" | "es";
export const AGREEMENT_TEXT = {
  en: { title: "Agreements", all: "Agree to all", view: "View", required: "Required", close: "Close", need: "Tick this box to continue.",
    terms: "I agree to the Terms of Service and Privacy Policy", termsView: "Please read both documents before you agree. Each one opens in a new tab.",
    bio: "Identity verification photo (biometric) consent", sms: "Text messages about work", projectText: "Project text messages", projectEmail: "Project emails" },
  es: { title: "Acuerdos", all: "Aceptar todo", view: "Ver", required: "Obligatorio", close: "Cerrar", need: "Marca esta casilla para continuar.",
    terms: "Acepto los Términos del servicio y la Política de privacidad", termsView: "Lee ambos documentos antes de aceptar. Cada uno se abre en una pestaña nueva.",
    bio: "Consentimiento para la foto de verificación de identidad (biométrico)", sms: "Mensajes de texto sobre trabajo", projectText: "Mensajes de texto del proyecto", projectEmail: "Correos electrónicos del proyecto" },
} as const;

export type AgreementCheck = { key: string; required?: boolean; checked: boolean };
export const allAgreed = (rows: AgreementCheck[]) => rows.length > 0 && rows.every((r) => r.checked);
/** The first required row that is not ticked, in the order shown. */
export const firstUnagreed = (rows: AgreementCheck[]) => rows.find((r) => r.required && !r.checked)?.key ?? null;

/** Never asked on the assignment page (owner Dec 12 2026): boot size, plus the items other pages already ask. */
export const DETAILS_NOT_ASKED: GapKey[] = ["boot_size", "availability", "email", "work_auth"];
export const detailsShown = (gaps: Gap[]) => gaps.filter((g) => !DETAILS_NOT_ASKED.includes(g.gap));
/** The face-photo consent is required when a photo is on file, is being taken now, or the photo itself is required. */
export function bioConsentRequired(gaps: Gap[], patch: ProfilePatch) {
  return gaps.some((g) => g.gap === "biometric_consent") || !!patch.photo_url || gaps.find((g) => g.gap === "photo")?.level === "required";
}
const DETAIL_ORDER: GapKey[] = ["sex", "shirt_size", "zip", "photo", "terms", "biometric_consent"];
/** What still blocks "Save and continue" on the assignment page, in the order shown (details first, then agreements). */
export function detailsMissing(all: Gap[], patch: ProfilePatch): GapKey[] {
  const gaps = detailsShown(all), has = (k: GapKey) => gaps.some((g) => g.gap === k);
  return DETAIL_ORDER.filter((k) => {
    if (k === "biometric_consent") return (has("biometric_consent") || has("photo")) && bioConsentRequired(gaps, patch) && !patch.biometric_consent;
    if (k === "photo") return gaps.find((g) => g.gap === "photo")?.level === "required" && !patch.photo_url;
    return has(k) && !gapFilled(k, patch);
  });
}
