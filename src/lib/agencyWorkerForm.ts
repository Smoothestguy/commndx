// Agency worker onboarding: the worker's own form, shown with the agency's name and logo only.
// The agency is the employer. Fairfield Response Group appears only in the acceptance checkbox above Submit, the footer fine print and the help line.
// This form never asks for SSN/tax ID, W-9, W-4, bank details, I-9, FRG agreements or pay.
export type FormLang = "en" | "es";
export type AgencyForm = {
  first_name: string | null; last_name: string | null; email: string | null; zip: string | null; gender: "male" | "female" | null;
  shirt_size: string | null; boot_size: string | null; phone_last4: string | null; has_photo: boolean;
  employer_ack: boolean; site_terms: boolean; text_consent: boolean; completed_at: string | null;
};
export const STEPS = ["you", "photo", "contact", "documents", "confirm"] as const;
export type Step = (typeof STEPS)[number];
/** Fields this form may collect. Anything about tax, banking, work eligibility or pay is deliberately absent. */
export const COLLECTED = ["legal name", "mobile", "email", "photo", "home zip", "sex", "shirt size", "boot size", "emergency contact", "languages", "certifications", "photo id", "site terms", "project text consent"] as const;

/** The one required acceptance, in fine print just above Submit. Saved with its time and this version; change the version when the wording changes. */
export const EMPLOYER_ACK_VERSION = "agency-employer-v1-2026-12";
export const employerAcceptance = (lang: FormLang, agency: string) => lang === "es"
  ? `Entiendo que soy empleado de ${agency}, no de Fairfield Response Group, y que estoy contratado para trabajar en proyectos de Fairfield Response Group.`
  : `I understand I am employed by ${agency}, not Fairfield Response Group, and am contracted to work on Fairfield Response Group projects.`;
export const finePrint = (lang: FormLang) => (lang === "es" ? "Contratado por Fairfield Response Group" : "Contracted by Fairfield Response Group");

export type Basics = { first_name: string; last_name: string; email: string; zip: string; gender: string; shirt_size: string; boot_size: string };
/** What still blocks the first step. */
export function basicsProblems(b: Basics): (keyof Basics)[] {
  const bad: (keyof Basics)[] = [];
  if (!b.first_name.trim() || /[0-9@<>]/.test(b.first_name)) bad.push("first_name");
  if (!b.last_name.trim() || /[0-9@<>]/.test(b.last_name)) bad.push("last_name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email.trim())) bad.push("email");
  if (!/^\d{5}$/.test(b.zip)) bad.push("zip");
  if (b.gender !== "male" && b.gender !== "female") bad.push("gender");
  if (!b.shirt_size) bad.push("shirt_size");
  if (!b.boot_size) bad.push("boot_size");
  return bad;
}
/** The first step that still needs something, so a returning worker lands where they stopped. */
export function firstOpenStep(f: AgencyForm, extras: { emergency: unknown; languages: string[] } | null | undefined): Step {
  if (!f.first_name || !f.last_name || !f.email || !f.zip || !f.gender || !f.shirt_size || !f.boot_size) return "you";
  if (!f.has_photo) return "photo";
  if (!extras?.emergency || !extras.languages.length) return "contact";
  return "confirm";
}

export const FORM_TEXT = {
  en: {
    title: "Worker profile", step: (n: number, of: number) => `Step ${n} of ${of}`, next: "Save and continue", back: "Back", saving: "Saving…",
    you: "About you", legal: "Use your legal name, as on your ID.", first: "Legal first name", last: "Legal last name", mobile: "Mobile", mobileOk: (l4: string) => `Number ending in ${l4}, confirmed by code`,
    email: "Email", zip: "Home ZIP code", fix: "Please complete the highlighted items.", emailBad: "That email can't be used. Check it.", nameBad: "Enter your legal first and last name.", failed: "We couldn't save that. Please try again.",
    photo: "Your photo", photoDone: "Your photo is on file.", photoNeed: "Add a photo of your face to continue.",
    contact: "Emergency contact and languages", contactNeed: "Save an emergency contact and choose at least one language.",
    documents: "Certifications and photo ID", documentsHelp: "Both are optional for now. You can add them later with the same link.",
    confirm: "Review and confirm", termsTitle: "Site terms",
    terms: [
      ["Safety", "I will follow the safety instructions given on site, wear the protective equipment required for my task, and report injuries, hazards and unsafe conditions to the site lead right away."],
      ["Site rules", "I will follow the site's rules and the site lead's directions, stay in the areas I am assigned to, and will not work under the influence of alcohol or drugs."],
      ["Timekeeping and check-in", "I will check in and out myself, at the site, for every shift, using the method the site uses. My recorded hours are reported to my employer."],
      ["Photo", "My photo may be used to confirm my identity at site check-in, as described in the photo consent I gave on this form."],
    ] as [string, string][],
    termsAgree: "I have read and agree to these site terms.",
    textTitle: "Text me about my project", textHelp: "Site details, check-in and schedule messages for projects I am assigned to. No job offers or recruiting messages. Message and data rates may apply. Reply STOP to stop.",
    submit: "Confirm and finish", missing: "Some required items are still missing. Go back and complete them.",
    doneTitle: "You're all set", doneSub: (a: string) => `Your profile is complete. ${a} will tell you where and when to report. You can close this page.`, edit: "Update my details", help: "Questions? Text",
    idHelp: (a: string) => `A photo of your driver's license, state ID or passport. It is kept private: ${a} only sees that it is on file.`,
  },
  es: {
    title: "Perfil del trabajador", step: (n: number, of: number) => `Paso ${n} de ${of}`, next: "Guardar y continuar", back: "Atrás", saving: "Guardando…",
    you: "Sobre usted", legal: "Use su nombre legal, como aparece en su identificación.", first: "Nombre legal", last: "Apellido legal", mobile: "Celular", mobileOk: (l4: string) => `Número terminado en ${l4}, confirmado con código`,
    email: "Correo electrónico", zip: "Código postal de casa", fix: "Complete los datos marcados.", emailBad: "Ese correo no se puede usar. Revíselo.", nameBad: "Escriba su nombre y apellido legales.", failed: "No pudimos guardar. Inténtelo de nuevo.",
    photo: "Su foto", photoDone: "Su foto ya está registrada.", photoNeed: "Agregue una foto de su cara para continuar.",
    contact: "Contacto de emergencia e idiomas", contactNeed: "Guarde un contacto de emergencia y elija al menos un idioma.",
    documents: "Certificaciones e identificación con foto", documentsHelp: "Ambas son opcionales por ahora. Puede agregarlas después con el mismo enlace.",
    confirm: "Revisar y confirmar", termsTitle: "Reglas del sitio",
    terms: [
      ["Seguridad", "Seguiré las instrucciones de seguridad del sitio, usaré el equipo de protección requerido para mi tarea e informaré de inmediato al encargado del sitio sobre lesiones, peligros y condiciones inseguras."],
      ["Reglas del sitio", "Seguiré las reglas del sitio y las indicaciones del encargado, permaneceré en las áreas que me asignen y no trabajaré bajo los efectos del alcohol o las drogas."],
      ["Registro de horas y de llegada", "Registraré yo mismo mi entrada y salida, en el sitio, en cada turno, con el método que use el sitio. Mis horas registradas se informan a mi empleador."],
      ["Foto", "Mi foto puede usarse para confirmar mi identidad al registrarme en el sitio, como se describe en el consentimiento de foto que di en este formulario."],
    ] as [string, string][],
    termsAgree: "He leído y acepto estas reglas del sitio.",
    textTitle: "Envíenme mensajes sobre mi proyecto", textHelp: "Detalles del sitio, registro de llegada y horarios de los proyectos a los que estoy asignado. Sin ofertas de trabajo ni mensajes de reclutamiento. Pueden aplicarse tarifas de mensajes y datos. Responda STOP para dejar de recibirlos.",
    submit: "Confirmar y terminar", missing: "Todavía faltan datos obligatorios. Regrese y complételos.",
    doneTitle: "Todo listo", doneSub: (a: string) => `Su perfil está completo. ${a} le dirá dónde y cuándo presentarse. Puede cerrar esta página.`, edit: "Actualizar mis datos", help: "¿Preguntas? Envíe un mensaje al",
    idHelp: (a: string) => `Una foto de su licencia de conducir, identificación estatal o pasaporte. Se guarda en privado: ${a} solo ve que está registrada.`,
  },
};
