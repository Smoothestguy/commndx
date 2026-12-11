// Every word the public apply flow shows, in one language at a time. The language comes from the selector
// (default: the phone's language, remembered). Answer VALUES stay English so scoring, filters and staff
// screens read one vocabulary; only the labels are translated.
import type { ApplyLang } from "@/lib/applyPage";

export const APPLY_LANG_KEY = "preferred_form_language";

/** Saved choice first, then the browser language; only English and Spanish are complete. */
export function initialApplyLang(saved?: string | null, browser?: string | null): ApplyLang {
  if (saved === "en" || saved === "es") return saved;
  return String(browser ?? "").toLowerCase().startsWith("es") ? "es" : "en";
}

type Opt = { value: string; en: string; es: string };
export interface StandardQuestion { id: string; en: string; es: string; options: Opt[] }
const yesNo: Opt[] = [{ value: "Yes", en: "Yes", es: "Sí" }, { value: "No", en: "No", es: "No" }];

/** Screening questions shown as tap choices. Ids are the answer keys scoring and Workforce already use. */
export const STANDARD_QUESTIONS: StandardQuestion[] = [
  { id: "available_start", en: "When can you start?", es: "¿Cuándo puedes empezar?", options: [
    { value: "Today", en: "Today", es: "Hoy" }, { value: "Within 3 days", en: "Within 3 days", es: "En 3 días" },
    { value: "Within a week", en: "Within a week", es: "En una semana" }, { value: "Later", en: "Later", es: "Más adelante" },
    // Older choices still shown correctly if a template keeps them.
    { value: "Immediately", en: "Immediately", es: "De inmediato" }, { value: "Within 1 week", en: "Within 1 week", es: "En 1 semana" },
    { value: "Within 2 weeks", en: "Within 2 weeks", es: "En 2 semanas" }, { value: "Other", en: "Other", es: "Otro" },
  ] },
  { id: "days_per_week", en: "Days you can work per week", es: "Días que puedes trabajar por semana", options: ["1", "2", "3", "4", "5", "6", "7"].map((n) => ({ value: n, en: n, es: n })) },
  { id: "shift_pref", en: "Shifts you can work", es: "Turnos que puedes trabajar", options: [
    { value: "Day", en: "Day", es: "Día" }, { value: "Night", en: "Night", es: "Noche" }, { value: "Either", en: "Either", es: "Cualquiera" } ] },
  { id: "long_shifts_ok", en: "Are 12-hour shifts OK?", es: "¿Puedes trabajar turnos de 12 horas?", options: yesNo },
  { id: "travel_ok", en: "Willing to travel / stay near the site if lodging is provided?", es: "¿Puedes viajar o quedarte cerca del sitio si damos alojamiento?", options: [
    ...yesNo, { value: "Depends on location", en: "Depends", es: "Depende" }, { value: "Depends", en: "Depends", es: "Depende" } ] },
  { id: "transportation", en: "Do you have reliable transportation?", es: "¿Tienes transporte confiable?", options: yesNo },
  { id: "work_auth", en: "Are you legally authorized to work in the U.S.?", es: "¿Estás autorizado legalmente para trabajar en EE. UU.?", options: yesNo },
];
export const STANDARD_IDS = new Set(STANDARD_QUESTIONS.map((q) => q.id));
export const standardQuestion = (id: string) => STANDARD_QUESTIONS.find((q) => q.id === id);
export const optionLabel = (q: StandardQuestion | undefined, value: string, lang: ApplyLang) => q?.options.find((o) => o.value === value)?.[lang] ?? value;

/** "Later" may carry the date the applicant picked; the stored answer is then that date (YYYY-MM-DD). */
export const isStartDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Spanish wording for the other questions on the company's standard forms (unknown fields fall back to translation). */
export const FIELD_ES: Record<string, { label: string; placeholder?: string; helpText?: string; options?: Record<string, string> }> = {
  past_experience: { label: "Experiencia (opcional)", placeholder: "Oficios, años de experiencia y sitios donde has trabajado" },
  labor_experience: { label: "Experiencia en labor / construcción / eventos (opcional)", placeholder: "p. ej., 2 años en demolición, montaje de carpas" },
  lift_50: { label: "¿Puedes levantar 50 libras varias veces y trabajar de pie todo el turno?", options: { Yes: "Sí", No: "No" } },
  outdoor_ok: { label: "¿Puedes trabajar al aire libre con calor, frío o lluvia?", options: { Yes: "Sí", No: "No" } },
  own_ppe: { label: "¿Tienes tu propio equipo de protección básico (botas, guantes, chaleco)?", options: { "Yes — all": "Sí, todo", Some: "Algo", None: "Nada" } },
  equipment_classes: { label: "¿Qué equipos sabes operar?", options: { "Skid Steer": "Minicargador", Excavator: "Excavadora", Forklift: "Montacargas", Telehandler: "Manipulador telescópico", Backhoe: "Retroexcavadora", Dozer: "Topadora", "Dump Truck": "Camión de volteo", Other: "Otro" } },
  years_experience: { label: "Años de experiencia operando / en el oficio", options: { "Less than 1": "Menos de 1" } },
  certifications: { label: "Tus certificaciones actuales (OSHA, NCCCO, montacargas, clase de CDL, etc.)", placeholder: "p. ej., OSHA 30, CDL clase A" },
  cdl: { label: "¿Tienes una licencia CDL vigente?", options: { No: "No", "Class A": "Clase A", "Class B": "Clase B", "Class C": "Clase C" } },
  supervisor_experience: { label: "¿Has dirigido una cuadrilla?", options: { Yes: "Sí", No: "No" } },
};
/** English wording for the two experience lines (the templates keep their longer staff labels). */
export const FIELD_EN: Record<string, { label: string }> = {
  past_experience: { label: "Experience (optional)" },
  labor_experience: { label: "Experience (optional)" },
};

/** Labels for answers whose question is no longer on the form, so older applications still read correctly. */
export const ANSWER_LABELS: Record<string, string> = {
  prior_frg: "Have you worked with Fairfield before?",
  available_start: "When can you start?",
  days_per_week: "Days available per week",
  shift_pref: "Shifts OK",
  long_shifts_ok: "12-hour shifts OK",
  travel_ok: "Willing to travel / stay near site",
  transportation: "Reliable transportation",
  work_auth: "Authorized to work in the U.S.",
  past_experience: "Experience",
  labor_experience: "Experience",
  position_applying_for: "Position applying for",
};

export type HistoryStatus = "received" | "under_review" | "hired" | "not_selected" | "closed";
export interface HistoryRow { title: string; applied_at: string; status: HistoryStatus }

export const FLOW_TEXT = {
  en: {
    company: "Fairfield Response Group", language: "Language",
    entryNew: "I'm new — Apply", entryNewSub: "About 90 seconds", entryReturning: "I've applied before", entryReturningSub: "We text you a code and fill in your details",
    deviceTitle: (n: string) => `Apply as ${n}?`, deviceApply: "Apply", deviceNotMe: "Not me",
    openingLink: "Opening your link…", linkInvalid: "That link expired or was already used. Enter your number below.",
    inviteExpired: "This invite link has expired. You can still apply below.", inviteInvalid: "This invite link isn't valid anymore. You can still apply below.",
    inviteLimited: "This link was opened too many times. Try again in an hour, or apply below.",
    inviteUsedTitle: "You've applied", inviteUsedSub: "We have your application for this job. We'll text you about next steps.", inviteNotMe: "Not you?", gateNotMe: "Not me — apply as someone else",
    inviteGoneTitle: "This link isn't valid", inviteGoneSub: "It may have expired or been typed wrong. You can still see our open jobs and apply.", inviteGoneJobs: "See open jobs",
    phoneTitle: "Enter your mobile number", phoneHelp: "We'll text a 6-digit code to confirm it's you.", mobile: "Mobile number",
    notFound: "We couldn't find that number, so let's start a new application. Your number is already filled in.",
    back: "Back", cont: "Continue", stepOf: (n: number) => `Step ${n} of 3`, stepYou: "You", stepJob: "The job", stepIdentity: "Identity & consent",
    firstName: "First name", lastName: "Last name", email: "Email (optional)", emailHelp: "Recommended — we send your onboarding link here.", zip: "Home ZIP code",
    didYouMean: (e: string) => `Did you mean ${e}?`,
    errFirst: "Enter your first name", errLast: "Enter your last name", errPhone: "Enter your 10-digit mobile number", errEmail: "That email doesn't look right", errZip: "Enter your 5-digit home ZIP code",
    position: "Position", positionPick: "Select a position", errPosition: "Select the position you're applying for", perHour: "/hr",
    laterDate: "Date you can start", optional: "optional", moreQuestions: "A few more for this job", requiredQuestions: "Required questions",
    errRequired: (l: string) => `Please answer: ${l}`, errUpload: (l: string) => `Please upload a file for ${l}`, errAddress: (l: string) => `Please complete ${l}`, selectOne: "Select one",
    certTitle: "Certifications (optional)", certHelp: "Have a forklift card, OSHA card or other certification? Adding it helps us place you faster.", certAdd: "Add certification",
    certType: "Certification", certPick: "Select type", certWhich: "Which certification?", certExpires: "Expiration date (optional)", certFile: "Photo or PDF (optional)", certRemove: "Remove certification",
    certTooLarge: "File too large (max 10 MB)", certWrongType: "Please upload an image or PDF", certUploadFailed: "Couldn't upload that file — you can still submit without it.",
    identityTitle: "Identity verification (biometric photo)", identityLine: "We use a photo of your face to confirm it's you at job-site check-in.",
    bioConsent: "I consent to Fairfield Response Group collecting and storing an image of my face (a biometric identifier) to verify my identity for hiring, job-site check-in and timekeeping. It will not be sold, leased or shared except with service providers who process it for these purposes or as required by law, and it will be deleted within one year after my last work with Fairfield or sooner on request.",
    bioNotice: "Biometric privacy notice", bioOptional: "You can apply without a photo.", bioRequired: "This job requires the identity photo, so this consent is needed to apply.",
    bioLocked: "Check the consent box above to take or upload your photo.", errBioConsent: "Please check the biometric consent box to add your photo.", errPhotoRequired: "A photo of your face is required for this job.",
    takePhoto: "Take photo", uploadPhoto: "Upload photo", changePhoto: "Change photo", uploading: "Uploading…", photoHelp: "Face the camera, good light, no sunglasses. It is cropped to a square.", uploadFailed: "The photo could not be uploaded. Please try again.",
    gender: "Sex", errSex: "Please choose Male or Female.", male: "Male", female: "Female",
    agreeAll: "I agree to the Terms and to receive text messages (SMS) about jobs as described here.",
    smsDisclosure: "I agree to receive text messages from Fairfield Response Group about work notifications, assignments and clock-in links. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out.",
    terms: "Terms of Service", privacy: "Privacy Policy", errConsent: "Please check the box to continue.",
    submit: "Submit application", submitting: "Submitting…", uploadingFiles: "Uploading files…", retry: "Try again",
    confirmTitle: "Confirm and submit", confirmSub: (n: string) => `Welcome back, ${n}. Check your details and send.`, confirmSubNoName: "Welcome back. Check your details and send.", useDifferent: "Use different information", reapply: "Apply for this job",
    historyTitle: "Your applications", historyEmpty: "No earlier applications found for this number.", applied: (d: string) => `Applied ${d}`,
    status: { received: "Received", under_review: "Under review", hired: "Hired", not_selected: "Not selected this time", closed: "Closed" } as Record<HistoryStatus, string>,
    locationTitle: "Location required", locationAsking: "Requesting your location…", locationAllow: "Please allow location access when asked to submit this form.", locationError: (e: string) => `${e}. Please turn on location access to submit this form.`, errLocation: "Location access is required to submit this form. Turn on location services and try again.",
    failGeneric: "We couldn't send your application just now. Please try again in a moment.", failConnection: "Connection problem — your answers are saved. Tap Submit again when you have signal.",
    failDuplicate: "You've already applied for this position.", failBlocked: "Something on our side blocked the submission. We've been told — please try again shortly.",
    successTitle: "Application received!", successDefault: "Thank you for applying. We will review your application and text you if you're selected.", successToast: "Thank you for applying!",
    follow: "Follow us on Facebook for new job postings", followBtn: "Follow us on Facebook", redirecting: (s: number) => `Redirecting in ${s}…`,
    unavailableTitle: "Position unavailable", unavailable: "This job posting is no longer accepting applications or does not exist.",
    codeTitle: "Enter your code", codeWelcome: (m: string) => `We texted a code to ${m}. Enter it to continue. If you've applied before, we'll fill in your details.`, codeOnFile: "This contact is already on file. Enter the code we sent to confirm it's you.",
    codeSentTo: (w: string, c: string) => `We sent a 6-digit code to your ${w}: ${c}`, codeEmail: "email", codePhone: "phone", codeConfirm: "Confirm", codeNoCode: "Didn't get the code?", codeResend: "Send a new code",
    codeSkipNew: "Continue without code", codeCant: "I can't get the code", codeLabel: "Verification code", codeCouldntText: "We couldn't text a code — please continue with the form.",
    codeReasons: { wrong_code: "That code isn't right.", expired: "That code expired. Send a new one.", too_many_attempts: "Too many tries. Send a new code.", rate_limited: "Too many codes sent. Try again later or tap “I can't get the code”.", unavailable: "We couldn't send a code right now.", error: "We couldn't reach the server.", invalid: "Send a new code." } as Record<string, string>,
  },
  es: {
    company: "Fairfield Response Group", language: "Idioma",
    entryNew: "Soy nuevo — Aplicar", entryNewSub: "Unos 90 segundos", entryReturning: "Ya apliqué antes", entryReturningSub: "Te enviamos un código y llenamos tus datos",
    deviceTitle: (n: string) => `¿Aplicar como ${n}?`, deviceApply: "Aplicar", deviceNotMe: "No soy yo",
    openingLink: "Abriendo tu enlace…", linkInvalid: "Ese enlace venció o ya se usó. Ingresa tu número abajo.",
    inviteExpired: "Este enlace de invitación venció. Aún puedes aplicar abajo.", inviteInvalid: "Este enlace de invitación ya no es válido. Aún puedes aplicar abajo.",
    inviteLimited: "Este enlace se abrió demasiadas veces. Intenta de nuevo en una hora o aplica abajo.",
    inviteUsedTitle: "Ya aplicaste", inviteUsedSub: "Ya tenemos tu solicitud para este trabajo. Te enviaremos un mensaje con los próximos pasos.", inviteNotMe: "¿No eres tú?", gateNotMe: "No soy yo — aplicar como otra persona",
    inviteGoneTitle: "Este enlace no es válido", inviteGoneSub: "Puede que haya vencido o esté mal escrito. Aún puedes ver nuestros trabajos y aplicar.", inviteGoneJobs: "Ver trabajos",
    phoneTitle: "Ingresa tu número de celular", phoneHelp: "Te enviaremos un código de 6 dígitos para confirmar que eres tú.", mobile: "Número de celular",
    notFound: "No encontramos ese número, así que empecemos una solicitud nueva. Tu número ya está puesto.",
    back: "Atrás", cont: "Continuar", stepOf: (n: number) => `Paso ${n} de 3`, stepYou: "Tú", stepJob: "El trabajo", stepIdentity: "Identidad y consentimiento",
    firstName: "Nombre", lastName: "Apellido", email: "Correo electrónico (opcional)", emailHelp: "Recomendado — ahí enviamos tu enlace de registro.", zip: "Código postal de tu casa",
    didYouMean: (e: string) => `¿Quisiste decir ${e}?`,
    errFirst: "Escribe tu nombre", errLast: "Escribe tu apellido", errPhone: "Escribe tu celular de 10 dígitos", errEmail: "Ese correo no parece correcto", errZip: "Escribe tu código postal de 5 dígitos",
    position: "Puesto", positionPick: "Selecciona un puesto", errPosition: "Selecciona el puesto al que aplicas", perHour: "/h",
    laterDate: "Fecha en que puedes empezar", optional: "opcional", moreQuestions: "Unas más para este trabajo", requiredQuestions: "Preguntas obligatorias",
    errRequired: (l: string) => `Responde por favor: ${l}`, errUpload: (l: string) => `Sube un archivo para ${l}`, errAddress: (l: string) => `Completa ${l}`, selectOne: "Selecciona una opción",
    certTitle: "Certificaciones (opcional)", certHelp: "¿Tienes tarjeta de montacargas, OSHA u otra certificación? Agregarla nos ayuda a ubicarte más rápido.", certAdd: "Agregar certificación",
    certType: "Certificación", certPick: "Selecciona el tipo", certWhich: "¿Cuál certificación?", certExpires: "Fecha de vencimiento (opcional)", certFile: "Foto o PDF (opcional)", certRemove: "Quitar certificación",
    certTooLarge: "Archivo muy grande (máx. 10 MB)", certWrongType: "Sube una imagen o un PDF", certUploadFailed: "No se pudo subir el archivo — puedes enviar sin él.",
    identityTitle: "Verificación de identidad (foto biométrica)", identityLine: "Usamos una foto de tu cara para confirmar que eres tú al registrarte en el sitio de trabajo.",
    bioConsent: "Doy mi consentimiento para que Fairfield Response Group recopile y guarde una imagen de mi cara (un identificador biométrico) para verificar mi identidad en la contratación, el registro en el sitio de trabajo y el control de horas. No se venderá, arrendará ni compartirá, excepto con proveedores de servicios que la procesen para estos fines o cuando la ley lo exija, y se eliminará dentro de un año después de mi último trabajo con Fairfield o antes si lo solicito.",
    bioNotice: "Aviso de privacidad biométrica", bioOptional: "Puedes aplicar sin foto.", bioRequired: "Este trabajo requiere la foto de identidad, por eso se necesita este consentimiento para aplicar.",
    bioLocked: "Marca la casilla de consentimiento de arriba para tomar o subir tu foto.", errBioConsent: "Marca la casilla de consentimiento biométrico para agregar tu foto.", errPhotoRequired: "Este trabajo requiere una foto de tu cara.",
    takePhoto: "Tomar foto", uploadPhoto: "Subir foto", changePhoto: "Cambiar foto", uploading: "Subiendo…", photoHelp: "Mira a la cámara, con buena luz y sin lentes de sol. Se recorta en cuadrado.", uploadFailed: "No se pudo subir la foto. Inténtalo de nuevo.",
    gender: "Sexo", errSex: "Elige Masculino o Femenino.", male: "Masculino", female: "Femenino",
    agreeAll: "Acepto los Términos y recibir mensajes de texto (SMS) sobre trabajos como se describe aquí.",
    smsDisclosure: "Acepto recibir mensajes de texto de Fairfield Response Group sobre avisos de trabajo, asignaciones y enlaces para marcar entrada y salida. La frecuencia varía. Pueden aplicarse tarifas de mensajes y datos. Responde STOP para cancelar.",
    terms: "Términos del servicio", privacy: "Política de privacidad", errConsent: "Marca la casilla para continuar.",
    submit: "Enviar solicitud", submitting: "Enviando…", uploadingFiles: "Subiendo archivos…", retry: "Intentar de nuevo",
    confirmTitle: "Confirma y envía", confirmSub: (n: string) => `Bienvenido de nuevo, ${n}. Revisa tus datos y envía.`, confirmSubNoName: "Bienvenido de nuevo. Revisa tus datos y envía.", useDifferent: "Usar otros datos", reapply: "Aplicar a este trabajo",
    historyTitle: "Tus solicitudes", historyEmpty: "No encontramos solicitudes anteriores con este número.", applied: (d: string) => `Aplicaste el ${d}`,
    status: { received: "Recibida", under_review: "En revisión", hired: "Contratado", not_selected: "No seleccionado esta vez", closed: "Cerrada" } as Record<HistoryStatus, string>,
    locationTitle: "Se requiere ubicación", locationAsking: "Solicitando tu ubicación…", locationAllow: "Permite el acceso a tu ubicación cuando se te pida para enviar este formulario.", locationError: (e: string) => `${e}. Activa el acceso a la ubicación para enviar este formulario.`, errLocation: "Se requiere acceso a tu ubicación para enviar este formulario. Activa la ubicación e inténtalo de nuevo.",
    failGeneric: "No pudimos enviar tu solicitud en este momento. Inténtalo de nuevo en un momento.", failConnection: "Problema de conexión — tus respuestas están guardadas. Toca Enviar de nuevo cuando tengas señal.",
    failDuplicate: "Ya aplicaste para este puesto.", failBlocked: "Algo de nuestro lado bloqueó el envío. Ya nos avisaron — inténtalo de nuevo pronto.",
    successTitle: "¡Solicitud recibida!", successDefault: "Gracias por aplicar. Revisaremos tu solicitud y te enviaremos un texto si eres seleccionado.", successToast: "¡Gracias por aplicar!",
    follow: "Síguenos en Facebook para ver nuevos trabajos", followBtn: "Síguenos en Facebook", redirecting: (s: number) => `Redirigiendo en ${s}…`,
    unavailableTitle: "Puesto no disponible", unavailable: "Esta vacante ya no acepta solicitudes o no existe.",
    codeTitle: "Ingresa tu código", codeWelcome: (m: string) => `Te enviamos un código al ${m}. Ingrésalo para continuar. Si ya has aplicado antes, completaremos tus datos.`, codeOnFile: "Este contacto ya está registrado. Ingresa el código que enviamos para confirmar que eres tú.",
    codeSentTo: (w: string, c: string) => `Enviamos un código de 6 dígitos a tu ${w}: ${c}`, codeEmail: "correo", codePhone: "teléfono", codeConfirm: "Confirmar", codeNoCode: "¿No recibiste el código?", codeResend: "Enviar un código nuevo",
    codeSkipNew: "Continuar sin código", codeCant: "No recibo el código", codeLabel: "Código de verificación", codeCouldntText: "No pudimos enviar el código — continúa con la solicitud.",
    codeReasons: { wrong_code: "Ese código no es correcto.", expired: "El código venció. Envía uno nuevo.", too_many_attempts: "Demasiados intentos. Envía un código nuevo.", rate_limited: "Se enviaron demasiados códigos. Inténtalo más tarde o toca “No recibo el código”.", unavailable: "No pudimos enviar un código ahora.", error: "No pudimos conectar con el servidor.", invalid: "Envía un código nuevo." } as Record<string, string>,
  },
} as const;
export type FlowText = (typeof FLOW_TEXT)[ApplyLang];

/** Every English key must exist in Spanish (used by the test). */
export const missingSpanishKeys = () => Object.keys(FLOW_TEXT.en).filter((k) => !(k in FLOW_TEXT.es) || (FLOW_TEXT.es as Record<string, unknown>)[k] === "");

/** Version stored with each biometric (face photo) consent. Bump when the consent wording changes. */
export const BIOMETRIC_CONSENT_VERSION = "bio-v1-2026-12";
