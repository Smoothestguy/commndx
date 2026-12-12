// Agency worker onboarding: the worker's own form, shown with the agency's name and logo only.
// It exists for three things: a profile, hour tracking and mobilization tracking. Finishing takes about a minute on a phone.
// The agency is the employer. Fairfield Response Group appears only in the acceptance checkbox above Submit, the footer fine print and the help line.
// This form never asks for SSN/tax ID, W-9, W-4, bank details, I-9, FRG agreements or pay, and no longer asks for sex, languages or a photo ID.
export type FormLang = "en" | "es";
export type AgencyForm = {
  first_name: string | null; last_name: string | null; email: string | null; zip: string | null;
  shirt_size: string | null; boot_size: string | null; phone_last4: string | null; has_photo: boolean;
  employer_ack: boolean; /** Answer to the location question; null until answered. */ location: boolean | null; text_consent: boolean; completed_at: string | null;
  /** Asked only when it applies: sizes when Fairfield issues gear, certifications when a task order requires one. */
  asks: { gear: boolean; certs: boolean };
};
export const STEPS = ["you", "photo", "finish"] as const;
export type Step = (typeof STEPS)[number];
/** Always required. Anything about tax, banking, work eligibility or pay is deliberately absent. */
export const REQUIRED = ["legal name", "mobile", "face photo with its own biometric consent", "emergency contact", "location check-in answer", "employer acceptance"] as const;
/** Asked only in some cases, or optional. */
/**
 * The required photo is the biometric face photo that identifies the person at check-in, arrival and the kiosk. It uses the
 * same separate consent, wording, version and retention review as applicants (`BiometricPhotoStep`, `bio-v1-2026-12`); that consent names
 * who collects and stores the image and is never folded into the employer acceptance. Agencies never receive the photo.
 */
export const CONDITIONAL = ["shirt size", "boot size", "certifications"] as const;
export const OPTIONAL = ["home zip", "email", "project text consent"] as const;

/** The one required acceptance, in fine print just above Submit. Saved with its time and this version; change the version when the wording changes. */
export const EMPLOYER_ACK_VERSION = "agency-employer-v1-2026-12";
export const employerAcceptance = (lang: FormLang, agency: string) => lang === "es"
  ? `Entiendo que soy empleado de ${agency}, no de Fairfield Response Group, y que estoy contratado para trabajar en proyectos de Fairfield Response Group.`
  : `I understand I am employed by ${agency}, not Fairfield Response Group, and am contracted to work on Fairfield Response Group projects.`;
export const finePrint = (lang: FormLang) => (lang === "es" ? "Contratado por Fairfield Response Group" : "Contracted by Fairfield Response Group");
/** The neutral location question (owner wording). Saved with its time and this version. */
export const LOCATION_VERSION = "agency-mobe-v1-2026-12";
export const locationQuestion = (lang: FormLang) => (lang === "es" ? "¿Permitir registro de ubicación para movilización y llegada?" : "Allow location check-in for mobilization and arrival?");

export type Basics = { first_name: string; last_name: string; em_name: string; em_phone: string; email: string; zip: string; shirt_size: string; boot_size: string };
/** What still blocks the first step. Email and ZIP are optional, but must be valid when typed; sizes count only when Fairfield issues gear. */
export function basicsProblems(b: Basics, gear: boolean): (keyof Basics)[] {
  const bad: (keyof Basics)[] = [];
  if (!b.first_name.trim() || /[0-9@<>]/.test(b.first_name)) bad.push("first_name");
  if (!b.last_name.trim() || /[0-9@<>]/.test(b.last_name)) bad.push("last_name");
  if (b.em_name.trim().length < 2) bad.push("em_name");
  if (b.em_phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "").length !== 10) bad.push("em_phone");
  if (b.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email.trim())) bad.push("email");
  if (b.zip && !/^\d{5}$/.test(b.zip)) bad.push("zip");
  if (gear && !b.shirt_size) bad.push("shirt_size");
  if (gear && !b.boot_size) bad.push("boot_size");
  return bad;
}
/** The first step that still needs something, so a returning worker lands where they stopped. */
export function firstOpenStep(f: AgencyForm, extras: { emergency: unknown } | null | undefined): Step {
  if (!f.first_name || !f.last_name || !extras?.emergency || (f.asks.gear && (!f.shirt_size || !f.boot_size))) return "you";
  if (!f.has_photo) return "photo";
  return "finish";
}

export const FORM_TEXT = {
  en: {
    title: "Worker profile", step: (n: number, of: number) => `Step ${n} of ${of}`, next: "Save and continue", back: "Back", saving: "Saving…",
    you: "About you", legal: "Use your legal name, as on your ID.", first: "Legal first name", last: "Legal last name", mobile: "Mobile", mobileOk: (l4: string) => `Number ending in ${l4}, confirmed by code`,
    emergency: "Emergency contact", emName: "Contact name", emPhone: "Contact phone",
    optional: "Optional", email: "Email (optional)", zip: "Home ZIP (optional)", gear: "Gear sizes",
    fix: "Please complete the highlighted items.", emailBad: "That email can't be used. Check it or leave it empty.", nameBad: "Enter your legal first and last name.", failed: "We couldn't save that. Please try again.",
    photo: "Identity photo", photoNote: "A photo of your face confirms it's you at check-in, arrival and the kiosk.", photoDone: "Your photo and consent are on file.", photoNeed: "Check the consent box and add a photo of your face to continue.",
    finish: "Last step", certsHelp: "Your assignment asks for a certification. Add it here, or later with the same link.",
    locHelp: "One location point when you tap Start route and one when you tap I've arrived, on your arrival link. Nothing in between, and never at any other time.",
    allow: "Allow", deny: "Don't allow", locNeed: "Choose Allow or Don't allow to continue.",
    textTitle: "Text me about my project", textHelp: "Site details, check-in and schedule messages for projects I am assigned to. No job offers or recruiting messages. Message and data rates may apply. Reply STOP to stop.",
    submit: "Submit", missing: "Some required items are still missing. Go back and complete them.",
    doneTitle: "You're all set", doneSub: (a: string) => `Your profile is complete. ${a} will tell you where and when to report. You can close this page.`, edit: "Update my details", help: "Questions? Text",
  },
  es: {
    title: "Perfil del trabajador", step: (n: number, of: number) => `Paso ${n} de ${of}`, next: "Guardar y continuar", back: "Atrás", saving: "Guardando…",
    you: "Sobre usted", legal: "Use su nombre legal, como aparece en su identificación.", first: "Nombre legal", last: "Apellido legal", mobile: "Celular", mobileOk: (l4: string) => `Número terminado en ${l4}, confirmado con código`,
    emergency: "Contacto de emergencia", emName: "Nombre del contacto", emPhone: "Teléfono del contacto",
    optional: "Opcional", email: "Correo electrónico (opcional)", zip: "Código postal (opcional)", gear: "Tallas de equipo",
    fix: "Complete los datos marcados.", emailBad: "Ese correo no se puede usar. Revíselo o déjelo vacío.", nameBad: "Escriba su nombre y apellido legales.", failed: "No pudimos guardar. Inténtelo de nuevo.",
    photo: "Foto de identidad", photoNote: "Una foto de su cara confirma que es usted en el registro, la llegada y el quiosco.", photoDone: "Su foto y su consentimiento ya están registrados.", photoNeed: "Marque la casilla de consentimiento y agregue una foto de su cara para continuar.",
    finish: "Último paso", certsHelp: "Su asignación pide una certificación. Agréguela aquí, o después con el mismo enlace.",
    locHelp: "Un punto de ubicación cuando toca Iniciar ruta y otro cuando toca Ya llegué, en su enlace de llegada. Nada entre medio, y nunca en otro momento.",
    allow: "Permitir", deny: "No permitir", locNeed: "Elija Permitir o No permitir para continuar.",
    textTitle: "Envíenme mensajes sobre mi proyecto", textHelp: "Detalles del sitio, registro de llegada y horarios de los proyectos a los que estoy asignado. Sin ofertas de trabajo ni mensajes de reclutamiento. Pueden aplicarse tarifas de mensajes y datos. Responda STOP para dejar de recibirlos.",
    submit: "Enviar", missing: "Todavía faltan datos obligatorios. Regrese y complételos.",
    doneTitle: "Todo listo", doneSub: (a: string) => `Su perfil está completo. ${a} le dirá dónde y cuándo presentarse. Puede cerrar esta página.`, edit: "Actualizar mis datos", help: "¿Preguntas? Envíe un mensaje al",
  },
};
