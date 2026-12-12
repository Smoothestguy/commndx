import type { ApplyLang } from "@/lib/applyPage";

/**
 * "Finish your profile" — the list of what is missing comes from the database (`profile_gaps`), which is the
 * single rule for every screen. This file only names the gaps, holds the card wording and checks a patch.
 */
export type GapKey = "photo" | "biometric_consent" | "terms" | "zip" | "availability" | "sms_consent" | "email" | "work_auth" | "sex" | "shirt_size" | "boot_size";
/** Asked on the person's own screens whenever missing, whatever level the database gives them (staff completeness ignores them). */
export const ALWAYS_ASKED: GapKey[] = ["sex", "shirt_size", "boot_size"];
export type GapLevel = "required" | "recommended" | "optional";
export type Gap = { gap: GapKey; level: GapLevel; reason?: string };

export type ProfilePatch = {
  photo_url?: string;
  biometric_consent?: boolean;
  terms?: boolean;
  sms_consent?: boolean;
  email?: string;
  zip?: string;
  available_start?: string;
  days_per_week?: string;
  shift_pref?: string;
  work_auth?: string;
  gender?: "male" | "female";
  shirt_size?: string;
  boot_size?: string;
  language?: ApplyLang;
};

/** Staff-facing names (badge, filter, tooltips). */
export const GAP_LABEL: Record<GapKey, string> = {
  photo: "Photo", biometric_consent: "Biometric consent", terms: "Terms", zip: "ZIP", availability: "Availability",
  sms_consent: "Text consent", email: "Email", work_auth: "Work authorization", sex: "Sex", shirt_size: "Shirt size", boot_size: "Boot size",
};

/** A profile counts as complete when nothing required or recommended is missing (optional items never count). */
export const isIncomplete = (gaps: Gap[] | null | undefined) => !!gaps?.some((g) => g.level !== "optional");
export const countedGaps = (gaps: Gap[] | null | undefined) => (gaps ?? []).filter((g) => g.level !== "optional");

const filled = (gap: GapKey, p: ProfilePatch): boolean => {
  switch (gap) {
    case "photo": return !!p.photo_url && !!p.biometric_consent;
    case "biometric_consent": return !!p.biometric_consent;
    case "terms": return !!p.terms;
    case "zip": return /^\d{5}$/.test(p.zip ?? "");
    case "availability": return !!p.available_start;
    case "sms_consent": return !!p.sms_consent;
    case "email": return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email ?? "");
    case "work_auth": return !!p.work_auth;
    case "sex": return p.gender === "male" || p.gender === "female";
    case "shirt_size": return !!p.shirt_size;
    case "boot_size": return !!p.boot_size;
  }
};
export const gapFilled = filled;

/** Required gaps the patch does not cover yet; these block Continue. Recommended and optional ones never block. */
export const missingRequired = (gaps: Gap[], patch: ProfilePatch, skip: GapKey[] = []): GapKey[] =>
  gaps.filter((g) => (g.level === "required" || ALWAYS_ASKED.includes(g.gap)) && !skip.includes(g.gap) && !filled(g.gap, patch)).map((g) => g.gap);

/** Only the keys that carry an answer, so an untouched optional item is never sent. */
export function cleanProfilePatch(p: ProfilePatch): ProfilePatch {
  const out: ProfilePatch = {};
  if (p.photo_url && p.biometric_consent) out.photo_url = p.photo_url;
  if (p.biometric_consent) out.biometric_consent = true;
  if (p.terms) out.terms = true;
  if (p.sms_consent) out.sms_consent = true;
  if (p.email?.trim()) out.email = p.email.trim();
  if (p.zip?.trim()) out.zip = p.zip.trim();
  for (const k of ["available_start", "days_per_week", "shift_pref", "work_auth", "shirt_size", "boot_size"] as const) if (p[k]) out[k] = p[k];
  if (p.gender) out.gender = p.gender;
  if (p.language) out.language = p.language;
  return out;
}
export const patchHasAnswers = (p: ProfilePatch) => Object.keys(cleanProfilePatch({ ...p, language: undefined })).length > 0;

export const PROFILE_TEXT: Record<ApplyLang, {
  sex: string; male: string; female: string; shirt: string; boot: string; bootHelp: string; bootPick: string; sizesTitle: string; sizesEdit: string;
  title: string; sub: string; subOptionalOnly: string; required: string; recommended: string; optional: string; optionalHeading: string;
  photoOnFile: string; termsAgree: string; smsTitle: string; zip: string; zipHelp: string; email: string; emailHelp: string;
  save: string; saving: string; saved: string; later: string; allDone: string; errRequired: string; errSave: string; errEmail: string; errZip: string;
  hi: (name: string) => string; linkGone: string; linkGoneSub: string; pageTitle: string; doneTitle: string; doneSub: string; portalTitle: string;
}> = {
  en: {
    sex: "Gender", male: "Male", female: "Female", shirt: "Shirt size", boot: "Boot / shoe size (US)", bootHelp: "Used for boots and water shoes on flood assignments.", bootPick: "Select a size", sizesTitle: "My sizes", sizesEdit: "Change",
    title: "Finish your profile", sub: "A few things are missing. It takes about a minute.", subOptionalOnly: "Optional — these help us place you faster.",
    required: "Required", recommended: "Recommended", optional: "Optional", optionalHeading: "Optional",
    photoOnFile: "We already have your photo. We need your consent to keep using it.",
    termsAgree: "I agree to the Terms of Service and Privacy Policy.", smsTitle: "Text me about work (optional)",
    zip: "Home ZIP code", zipHelp: "So we can offer you work close to home.", email: "Email", emailHelp: "Optional. We send your onboarding link here when you are hired.",
    save: "Save", saving: "Saving…", saved: "Saved. Thank you.", later: "Not now", allDone: "Your profile is complete. Thank you.",
    errRequired: "Please complete the required items.", errSave: "We couldn't save that. Please try again.", errEmail: "That email can't be used. Check it or leave it empty.", errZip: "Enter a 5-digit ZIP code.",
    hi: (n) => `Hi ${n}`, linkGone: "This link is no longer available.", linkGoneSub: "Ask your Fairfield contact to send a new one.",
    pageTitle: "Update your profile", doneTitle: "You're all set", doneSub: "Your profile is up to date. You can close this page.", portalTitle: "Finish your profile",
  },
  es: {
    sex: "Género", male: "Masculino", female: "Femenino", shirt: "Talla de camisa", boot: "Talla de bota / zapato (EE. UU.)", bootHelp: "Se usa para botas y zapatos de agua en trabajos por inundación.", bootPick: "Elige una talla", sizesTitle: "Mis tallas", sizesEdit: "Cambiar",
    title: "Completa tu perfil", sub: "Faltan algunos datos. Toma cerca de un minuto.", subOptionalOnly: "Opcional: esto nos ayuda a asignarte más rápido.",
    required: "Obligatorio", recommended: "Recomendado", optional: "Opcional", optionalHeading: "Opcional",
    photoOnFile: "Ya tenemos tu foto. Necesitamos tu consentimiento para seguir usándola.",
    termsAgree: "Acepto los Términos del servicio y la Política de privacidad.", smsTitle: "Envíenme mensajes sobre trabajo (opcional)",
    zip: "Código postal de casa", zipHelp: "Para ofrecerte trabajo cerca de tu casa.", email: "Correo electrónico", emailHelp: "Opcional. Ahí enviamos tu enlace de ingreso cuando te contratamos.",
    save: "Guardar", saving: "Guardando…", saved: "Guardado. Gracias.", later: "Ahora no", allDone: "Tu perfil está completo. Gracias.",
    errRequired: "Completa los datos obligatorios.", errSave: "No pudimos guardar. Inténtalo de nuevo.", errEmail: "Ese correo no se puede usar. Revísalo o déjalo vacío.", errZip: "Escribe un código postal de 5 dígitos.",
    hi: (n) => `Hola ${n}`, linkGone: "Este enlace ya no está disponible.", linkGoneSub: "Pide a tu contacto de Fairfield que te envíe uno nuevo.",
    pageTitle: "Actualiza tu perfil", doneTitle: "Todo listo", doneSub: "Tu perfil está al día. Puedes cerrar esta página.", portalTitle: "Completa tu perfil",
  },
};
