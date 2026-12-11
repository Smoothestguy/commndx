// Worker- and applicant-facing system emails: built-in wording (English and Spanish), the merge fields, and the
// one renderer shared by the senders, "Send test to me" and the Settings → Emails preview. No Deno or browser
// APIs here so both sides import it. The owner's saved wording (public.email_templates) replaces subject,
// preheader and body only; the button, expiry, text line, sign-off and legal line are added here and cannot be
// removed. A body line is left out when a merge field on it has no value, so unknown job details never show blank.

export type Lang = 'en' | 'es';
export const EMAIL_KEYS = ['onboarding_link', 'onboarding_resend', 'onboarding_complete', 'verification_code', 'application_edit', 'workforce_invite', 'portal_invitation',
  'booked', 'checkin_open', 'checkin_last_call', 'unassigned_notice', 'leave_by', 'agency_invoice_approved', 'agency_portal_invite'] as const;
export type EmailKey = typeof EMAIL_KEYS[number];
export type EmailContent = { subject: string; preheader: string; body: string };
export type StoredTemplate = { subject_en: string; preheader_en: string; body_en: string; subject_es: string; preheader_es: string; body_es: string };
export type Vars = Record<string, string | number | null | undefined>;
export type Extras = { haveReady?: string[]; requested?: string[]; note?: string | null };
export type Rendered = { subject: string; preheader: string; html: string; text: string };

export const COMPANY = 'Fairfield Response Group';
/** The company text line; senders pass the live number, this is the fallback. Never a personal phone. */
export const COMPANY_TEXT_E164 = '+18555015395';
/** Postal address shown in job-opening (bulk) emails. */
export const COMPANY_ADDRESS = '14653 Northwest Fwy, Suite 138, Houston, TX 77040';
export const SENDERS = {
  admin: { from: `${COMPANY} <admin@fairfieldrg.com>`, replyTo: 'admin@fairfieldrg.com' },
  careers: { from: `${COMPANY} <careers@fairfieldrg.com>`, replyTo: 'careers@fairfieldrg.com' },
} as const;

export function formatPhone(e164: string): string {
  const d = String(e164 ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : '';
}
export function toE164(raw: string | null | undefined): string {
  const d = String(raw ?? '').replace(/\D/g, '');
  return d.length === 10 ? `+1${d}` : d.length === 11 && d.startsWith('1') ? `+${d}` : COMPANY_TEXT_E164;
}

/** The onboarding form's steps, in order, with what a person needs in hand for each. Titles must match the
 *  form (PersonnelOnboarding STEPS); a test fails when the form changes and this list does not. */
export const ONBOARDING_FORM_STEPS: { id: number; title: string; ready: Record<Lang, string[]> }[] = [
  { id: 1, title: 'Personal Info', ready: { en: [], es: [] } },
  { id: 2, title: 'Address', ready: { en: ['Your home address'], es: ['Tu dirección'] } },
  { id: 3, title: 'Work Authorization', ready: {
    en: ['Government photo ID (driver’s license, state ID or passport)', 'Social Security card and number, or your ITIN', 'If you are not a U.S. citizen: your work permit, green card or visa'],
    es: ['Identificación oficial con foto (licencia, identificación estatal o pasaporte)', 'Tarjeta y número de Seguro Social, o tu ITIN', 'Si no eres ciudadano de EE. UU.: tu permiso de trabajo, tarjeta de residente o visa'],
  } },
  { id: 4, title: 'Direct Deposit', ready: { en: ['Bank routing and account numbers for direct deposit'], es: ['Número de ruta y de cuenta del banco para el depósito directo'] } },
  { id: 5, title: 'W-9 Tax Form', ready: { en: ['Tax information for the W-9 form (contractor tax form)'], es: ['Información de impuestos para el formulario W-9 (formulario de contratista)'] } },
  { id: 6, title: 'Contractor Agreement', ready: { en: [], es: [] } },
  { id: 7, title: 'Emergency Contacts', ready: { en: ['An emergency contact: name, relationship and phone'], es: ['Un contacto de emergencia: nombre, parentesco y teléfono'] } },
  { id: 8, title: 'Review & Submit', ready: { en: [], es: [] } },
];
export const haveReadyItems = (lang: Lang): string[] => ONBOARDING_FORM_STEPS.flatMap((s) => s.ready[lang]);

type Def = {
  key: EmailKey; name: string; when: string; sender: keyof typeof SENDERS;
  /** Token the body must keep. */
  required: '{link}' | '{code}' | null;
  /** Insertable merge fields, in chip order. */
  fields: string[];
  /** Automatic block placed above the button when the body does not place it. */
  block?: 'have_ready' | 'requested_items';
  expiresDays?: number;
  /** Job-opening email: carries the unsubscribe link and postal address, and is never sent to someone who unsubscribed. */
  bulk?: boolean;
  cta?: Record<Lang, string>;
  fallbackSubject?: Record<Lang, string>;
  defaults: Record<Lang, EmailContent>;
};

const JOB = ['project', 'site', 'city_state', 'position', 'report_date'];
const JOB_EN = 'Project: {project}\nSite: {site}\nLocation: {city_state}\nPosition: {position}\nReport date: {report_date}';
const JOB_ES = 'Proyecto: {project}\nSitio: {site}\nUbicación: {city_state}\nPuesto: {position}\nFecha de presentación: {report_date}';

export const EMAIL_DEFS: Record<EmailKey, Def> = {
  onboarding_link: {
    key: 'onboarding_link', name: 'Onboarding link', when: 'Sent when an applicant is approved and needs to finish onboarding.',
    sender: 'admin', required: '{link}', fields: ['first_name', ...JOB, 'link', 'text_number', 'expires_days'], block: 'have_ready', expiresDays: 21,
    cta: { en: 'Start onboarding', es: 'Comenzar registro' },
    defaults: {
      en: { subject: 'Your Fairfield onboarding link — action needed', preheader: 'Finish your Fairfield onboarding. It takes about 10 minutes.',
        body: `# Your Fairfield onboarding link\n\nHi {first_name},\n\nYour application has been approved. Finish your onboarding to get on the roster. It takes about 10 minutes on your phone.\n\n${JOB_EN}\n\n{have_ready}\n\n{link}\n\nFor your security, we send a 6-digit code to the phone or email on file before the form opens.` },
      es: { subject: 'Tu enlace de registro de Fairfield — acción necesaria', preheader: 'Completa tu registro con Fairfield. Toma unos 10 minutos.',
        body: `# Tu enlace de registro de Fairfield\n\nHola {first_name},\n\nTu solicitud fue aprobada. Completa tu registro para entrar a la lista de trabajo. Toma unos 10 minutos desde tu teléfono.\n\n${JOB_ES}\n\n{have_ready}\n\n{link}\n\nPor tu seguridad, enviamos un código de 6 dígitos al teléfono o correo registrado antes de abrir el formulario.` },
    },
  },
  onboarding_resend: {
    key: 'onboarding_resend', name: 'Onboarding reminder / new link', when: 'Sent when someone asks for a new onboarding link.',
    sender: 'admin', required: '{link}', fields: ['first_name', ...JOB, 'link', 'text_number', 'expires_days'], block: 'have_ready', expiresDays: 21,
    cta: { en: 'Start onboarding', es: 'Comenzar registro' },
    defaults: {
      en: { subject: 'Your new Fairfield onboarding link', preheader: 'Here is your new link to finish onboarding.',
        body: `# Your new onboarding link\n\nHi {first_name},\n\nYou asked for a new onboarding link. Use the button below to finish your Fairfield onboarding.\n\n${JOB_EN}\n\n{have_ready}\n\n{link}\n\nIf you did not ask for this, you can ignore this email.` },
      es: { subject: 'Tu nuevo enlace de registro de Fairfield', preheader: 'Aquí está tu nuevo enlace para completar tu registro.',
        body: `# Tu nuevo enlace de registro\n\nHola {first_name},\n\nPediste un nuevo enlace de registro. Usa el botón de abajo para completar tu registro con Fairfield.\n\n${JOB_ES}\n\n{have_ready}\n\n{link}\n\nSi no lo pediste, puedes ignorar este correo.` },
    },
  },
  onboarding_complete: {
    key: 'onboarding_complete', name: 'Onboarding complete / welcome', when: 'Sent right after someone finishes onboarding.',
    sender: 'admin', required: null, fields: ['first_name', ...JOB, 'text_number'],
    defaults: {
      en: { subject: 'You’re all set — welcome to Fairfield Response Group', preheader: 'Your onboarding is complete. Here is what happens next.',
        body: `# You’re all set\n\nHi {first_name},\n\nYour onboarding is complete. Welcome to Fairfield Response Group.\n\n${JOB_EN}\n\nHow to clock in: your punch link comes by text. Tap it when you get to the site, and again when you leave.\n\nWe will text you if we need anything else.` },
      es: { subject: 'Todo listo — bienvenido a Fairfield Response Group', preheader: 'Tu registro está completo. Esto es lo que sigue.',
        body: `# Todo listo\n\nHola {first_name},\n\nTu registro está completo. Bienvenido a Fairfield Response Group.\n\n${JOB_ES}\n\nCómo marcar tu entrada: tu enlace para marcar llega por mensaje de texto. Tócalo cuando llegues al sitio y otra vez cuando salgas.\n\nTe enviaremos un mensaje si necesitamos algo más.` },
    },
  },
  verification_code: {
    key: 'verification_code', name: 'Verification code', when: 'Sent when a personal link or form asks for a 6-digit code by email.',
    sender: 'admin', required: '{code}', fields: ['code', 'text_number'],
    defaults: {
      en: { subject: 'Your Fairfield code', preheader: 'Your 6-digit code is inside.', body: 'Your Fairfield code is:\n\n{code}' },
      es: { subject: 'Tu código de Fairfield', preheader: 'Tu código de 6 dígitos está adentro.', body: 'Tu código de Fairfield es:\n\n{code}' },
    },
  },
  application_edit: {
    key: 'application_edit', name: 'Application update request', when: 'Sent when staff ask an applicant for missing information.',
    sender: 'admin', required: '{link}', fields: ['first_name', 'position', 'project', 'link', 'text_number', 'expires_days'], block: 'requested_items', expiresDays: 14,
    cta: { en: 'Update my application', es: 'Actualizar mi solicitud' },
    defaults: {
      en: { subject: 'Please update your Fairfield application — action needed', preheader: 'We need a couple more details to move your application forward.',
        body: '# Please update your application\n\nHi {first_name},\n\nWe are reviewing your application and need a little more information to move forward.\n\nPosition: {position}\nProject: {project}\n\n{requested_items}\n\n{link}\n\nYour earlier answers are saved and will be filled in for you.' },
      es: { subject: 'Actualiza tu solicitud de Fairfield — acción necesaria', preheader: 'Necesitamos un par de datos más para avanzar con tu solicitud.',
        body: '# Actualiza tu solicitud\n\nHola {first_name},\n\nEstamos revisando tu solicitud y necesitamos un poco más de información para continuar.\n\nPuesto: {position}\nProyecto: {project}\n\n{requested_items}\n\n{link}\n\nTus respuestas anteriores están guardadas y aparecerán ya llenas.' },
    },
  },
  workforce_invite: {
    key: 'workforce_invite', name: 'Job invite', when: 'Sent from Workforce when you invite people on file to a posting by email.',
    sender: 'careers', required: '{link}', fields: ['first_name', 'position', 'pay', 'report_date', 'city_state', 'project', 'site', 'link', 'text_number', 'expires_days'], expiresDays: 14, bulk: true,
    cta: { en: 'Apply now', es: 'Aplicar ahora' },
    fallbackSubject: { en: `New opening — ${COMPANY}`, es: `Nueva vacante — ${COMPANY}` },
    defaults: {
      en: { subject: `New opening: {position} — ${COMPANY}`, preheader: 'Your information is on file. Apply in one tap.',
        body: `# New opening: {position}\n\nHi {first_name},\n\n${COMPANY} has a new opening.\n\nPosition: {position}\nPay: {pay}\nStart: {report_date}\nLocation: {city_state}\n\nYour information is already on file. Apply in one tap:\n\n{link}` },
      es: { subject: `Nueva vacante: {position} — ${COMPANY}`, preheader: 'Tus datos ya están registrados. Aplica con un toque.',
        body: `# Nueva vacante: {position}\n\nHola {first_name},\n\n${COMPANY} tiene una nueva vacante.\n\nPuesto: {position}\nPago: {pay}\nInicio: {report_date}\nUbicación: {city_state}\n\nTus datos ya están registrados. Aplica con un toque:\n\n{link}` },
    },
  },
  portal_invitation: {
    key: 'portal_invitation', name: 'Portal invitation', when: 'Sent when staff invite a worker to their portal.',
    sender: 'admin', required: '{link}', fields: ['first_name', 'link', 'text_number', 'expires_days'], expiresDays: 7,
    cta: { en: 'Open my portal', es: 'Abrir mi portal' },
    defaults: {
      en: { subject: 'Your Fairfield worker portal invitation', preheader: 'Set up your portal to see your hours and pay.',
        body: '# Your worker portal\n\nHi {first_name},\n\nYou are invited to your Fairfield worker portal. There you can:\n\n- See your hours and sites\n- See your pay\n- Send expense reimbursements\n- Choose your notifications\n\n{link}' },
      es: { subject: 'Tu invitación al portal de trabajadores de Fairfield', preheader: 'Activa tu portal para ver tus horas y tu pago.',
        body: '# Tu portal de trabajador\n\nHola {first_name},\n\nTe invitamos a tu portal de trabajador de Fairfield. Ahí puedes:\n\n- Ver tus horas y sitios\n- Ver tu pago\n- Enviar reembolsos de gastos\n- Elegir tus notificaciones\n\n{link}' },
    },
  },
  agency_invoice_approved: {
    key: 'agency_invoice_approved', name: 'Agency invoice approved', when: 'Sent to the agency’s admins and to FF accounting when an FF admin approves an agency invoice. Only on approval.',
    sender: 'admin', required: '{link}', fields: ['agency', 'project', 'site', 'week_range', 'invoice_number', 'amount', 'approved_by', 'link', 'text_number'],
    cta: { en: 'View Approved Report', es: 'Ver informe aprobado' },
    defaults: {
      en: { subject: 'Subcontractor Invoice Approved — {agency} ({week_range})', preheader: 'Invoice {invoice_number} was approved.',
        body: '# Subcontractor invoice approved\n\nThe invoice below was approved.\n\nSubcontractor: {agency}\nProject: {project}\nSite: {site}\nWeek: {week_range}\nInvoice number: {invoice_number}\nApproved by: {approved_by}\n\n{link}' },
      es: { subject: 'Factura de subcontratista aprobada — {agency} ({week_range})', preheader: 'La factura {invoice_number} fue aprobada.',
        body: '# Factura de subcontratista aprobada\n\nLa siguiente factura fue aprobada.\n\nSubcontratista: {agency}\nProyecto: {project}\nSitio: {site}\nSemana: {week_range}\nNúmero de factura: {invoice_number}\nAprobada por: {approved_by}\n\n{link}' },
    },
  },
  agency_portal_invite: {
    key: 'agency_portal_invite', name: 'Agency portal invitation', when: 'Sent to a new agency portal user after a Fairfield admin approves the account the agency asked for.',
    sender: 'admin', required: '{link}', fields: ['first_name', 'agency', 'role', 'link', 'text_number'],
    cta: { en: 'Open the agency portal', es: 'Abrir el portal de la agencia' },
    defaults: {
      en: { subject: 'Your {agency} portal access for Fairfield Response Group', preheader: 'Sign in with this email address. We send you a code each time.',
        body: '# Your agency portal access\n\nHi {first_name},\n\n{agency} added you to its staffing agency portal for Fairfield Response Group.\n\nRole: {role}\n\nSign in with this email address. We send you a code each time, so there is no password.\n\n{link}' },
      es: { subject: 'Tu acceso al portal de {agency} para Fairfield Response Group', preheader: 'Entra con este correo. Te enviamos un código cada vez.',
        body: '# Tu acceso al portal de la agencia\n\nHola {first_name},\n\n{agency} te agregó a su portal de agencia para Fairfield Response Group.\n\nPuesto: {role}\n\nEntra con este correo. Te enviamos un código cada vez; no hay contraseña.\n\n{link}' },
    },
  },
  leave_by: {
    key: 'leave_by', name: 'Time to head out', when: 'Sent once per shift, shortly before the time to leave, when the person has not tapped Start route (sites with first-day check-in on).',
    sender: 'admin', required: '{link}', fields: ['first_name', 'site', 'city_state', 'report_time', 'link', 'text_number'],
    cta: { en: "I'm leaving now", es: 'Ya voy saliendo' },
    defaults: {
      en: { subject: 'Time to head out for {site}', preheader: 'Tap when you leave so the crew lead knows your ETA.',
        body: "# Time to head out\n\nHi {first_name},\n\nIt is about time to leave for your shift. Tap the button when you leave.\n\nSite: {site}\nLocation: {city_state}\nReport: {report_time}\n\n{link}" },
      es: { subject: 'Hora de salir a {site}', preheader: 'Toca al salir para que el jefe de cuadrilla sepa a qué hora llegas.',
        body: '# Hora de salir\n\nHola {first_name},\n\nYa casi es hora de salir a tu turno. Toca el botón al salir.\n\nSitio: {site}\nUbicación: {city_state}\nPreséntate: {report_time}\n\n{link}' },
    },
  },
  booked: {
    key: 'booked', name: 'Booked on a site', when: 'Sent when someone is booked on a site that uses first-day check-in.',
    sender: 'admin', required: '{link}', fields: ['first_name', 'site', 'city_state', 'address', 'position', 'report_time', 'deadline', 'link', 'text_number'],
    cta: { en: 'See my booking', es: 'Ver mi lugar' },
    defaults: {
      en: { subject: "You're booked: {site}", preheader: 'Your site, start time and what happens next.',
        body: "# You're booked\n\nHi {first_name},\n\nYou are booked on this site.\n\nSite: {site}\nAddress: {address}\nLocation: {city_state}\nPosition: {position}\nStart: {report_time}\n\nWe will ask you to check in before your first day. If you do not check in by {deadline}, you will be unassigned from the project.\n\n{link}" },
      es: { subject: 'Ya tienes lugar: {site}', preheader: 'Tu sitio, tu hora de inicio y lo que sigue.',
        body: '# Ya tienes lugar\n\nHola {first_name},\n\nTienes lugar en este sitio.\n\nSitio: {site}\nDirección: {address}\nUbicación: {city_state}\nPuesto: {position}\nInicio: {report_time}\n\nTe pediremos confirmar tu asistencia antes de tu primer día. Si no confirmas antes de {deadline}, quedarás sin asignar del proyecto.\n\n{link}' },
    },
  },
  checkin_open: {
    key: 'checkin_open', name: 'Check-in open', when: 'Sent when first-day check-in opens, and again as the reminder.',
    sender: 'admin', required: '{link}', fields: ['first_name', 'site', 'city_state', 'address', 'position', 'report_time', 'deadline', 'link', 'text_number'],
    cta: { en: "I'm coming / Can't make it", es: 'Voy a ir / No puedo ir' },
    defaults: {
      en: { subject: 'Check in for {report_time}', preheader: 'Tell us you are coming. It takes one tap.',
        body: "# Check in for your first day\n\nHi {first_name},\n\nPlease check in for your first day. Tap the button and choose \"I'm coming\" or \"Can't make it\".\n\nSite: {site}\nAddress: {address}\nPosition: {position}\nStart: {report_time}\nCheck in by: {deadline}\n\n{link}" },
      es: { subject: 'Confirma tu asistencia para {report_time}', preheader: 'Dinos que vas a ir. Es un toque.',
        body: '# Confirma tu primer día\n\nHola {first_name},\n\nConfirma tu asistencia para tu primer día. Toca el botón y elige "Voy a ir" o "No puedo ir".\n\nSitio: {site}\nDirección: {address}\nPuesto: {position}\nInicio: {report_time}\nConfirma antes de: {deadline}\n\n{link}' },
    },
  },
  checkin_last_call: {
    key: 'checkin_last_call', name: 'Check-in last call', when: 'Final warning before the check-in deadline.',
    sender: 'admin', required: '{link}', fields: ['first_name', 'site', 'city_state', 'address', 'position', 'report_time', 'deadline', 'link', 'text_number'],
    cta: { en: 'Check in now', es: 'Confirmar ahora' },
    defaults: {
      en: { subject: 'Last call: check in by {deadline}', preheader: 'Without a check-in you will be unassigned from the project.',
        body: '# Last call\n\nHi {first_name},\n\nWe have not heard from you. Check in by {deadline} or you will be unassigned from the project and your spot goes to someone else.\n\nSite: {site}\nStart: {report_time}\n\n{link}' },
      es: { subject: 'Último aviso: confirma antes de {deadline}', preheader: 'Sin confirmar, quedarás sin asignar del proyecto.',
        body: '# Último aviso\n\nHola {first_name},\n\nNo hemos sabido de ti. Confirma antes de {deadline} o quedarás sin asignar del proyecto y tu lugar será para otra persona.\n\nSitio: {site}\nInicio: {report_time}\n\n{link}' },
    },
  },
  unassigned_notice: {
    key: 'unassigned_notice', name: 'Unassigned from project', when: 'Sent when the check-in deadline passes with no check-in.',
    sender: 'admin', required: '{link}', fields: ['first_name', 'site', 'city_state', 'address', 'position', 'report_time', 'deadline', 'link', 'text_number'],
    cta: { en: 'Request to be put back', es: 'Pedir que me regresen' },
    defaults: {
      en: { subject: 'You were unassigned from {site}', preheader: 'We did not get your check-in. You can ask to be put back.',
        body: '# You were unassigned from the project\n\nHi {first_name},\n\nWe did not get your check-in for {site} ({report_time}), so you were unassigned from the project.\n\nIf you still want to work this job, ask to be put back. A manager will review it.\n\n{link}' },
      es: { subject: 'Quedaste sin asignar de {site}', preheader: 'No recibimos tu confirmación. Puedes pedir que te regresen.',
        body: '# Quedaste sin asignar del proyecto\n\nHola {first_name},\n\nNo recibimos tu confirmación para {site} ({report_time}), así que quedaste sin asignar del proyecto.\n\nSi todavía quieres este trabajo, pide que te regresen. Un gerente lo revisará.\n\n{link}' },
    },
  },
};

/** Older invite wording used these names; they keep working. */
const ALIASES: Record<string, string> = { title: 'position', start: 'report_date', location: 'city_state' };
const BLOCKS = ['link', 'have_ready', 'requested_items', 'code'];
const TOKEN = /\{([a-z_]+)\}/g;

export function contentFor(key: EmailKey, lang: Lang, stored?: Partial<StoredTemplate> | null): EmailContent {
  const d = EMAIL_DEFS[key].defaults[lang];
  const s = (stored ?? {}) as Record<string, unknown>;
  const pick = (f: 'subject' | 'preheader' | 'body', allowEmpty = false) => {
    const v = s[`${f}_${lang}`];
    return typeof v === 'string' && (allowEmpty || v.trim()) ? v : d[f];
  };
  return { subject: pick('subject'), preheader: stored ? pick('preheader', true) : d.preheader, body: pick('body') };
}

/** Problems that refuse a save: a missing required piece, or a merge field this email does not have. */
export function validateContent(key: EmailKey, c: EmailContent): string[] {
  const def = EMAIL_DEFS[key], errors: string[] = [];
  if (!c.subject.trim()) errors.push('Subject is required.');
  if (!c.body.trim()) errors.push('Message is required.');
  if (def.required && !c.body.includes(def.required)) errors.push(`The message must keep ${def.required}.`);
  const known = new Set([...def.fields, ...Object.keys(ALIASES), ...(def.block ? [def.block] : [])]);
  const unknown = new Set<string>();
  for (const part of [c.subject, c.preheader, c.body]) for (const m of part.matchAll(TOKEN)) if (!known.has(m[1])) unknown.add(`{${m[1]}}`);
  if (unknown.size) errors.push(`Not available in this email: ${[...unknown].join(', ')}.`);
  for (const part of [c.subject, c.preheader]) if (/\{(link|code|have_ready|requested_items)\}/.test(part)) errors.push('The link, code and lists can only go in the message.');
  return errors;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

function values(lang: Lang, key: EmailKey, vars: Vars): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) out[k] = v == null ? '' : String(v).trim();
  if (!out.first_name) out.first_name = lang === 'es' ? 'qué tal' : 'there';
  if (!out.text_number) out.text_number = formatPhone(COMPANY_TEXT_E164);
  if (!out.expires_days && EMAIL_DEFS[key].expiresDays) out.expires_days = String(EMAIL_DEFS[key].expiresDays);
  return out;
}
const fieldOf = (name: string) => ALIASES[name] ?? name;
/** Fills inline fields in a single-line string; returns null when a field on it has no value. */
function fillLine(line: string, v: Record<string, string>, map: (s: string) => string = (s) => s): string | null {
  let empty = false;
  const out = line.replace(TOKEN, (m, name: string) => {
    const f = fieldOf(name);
    if (BLOCKS.includes(f) && f !== 'link' && f !== 'code') return m;
    if (!v[f]) { empty = true; return ''; } // not known for this person: the whole line is left out
    return map(v[f]);
  });
  return empty ? null : out;
}

const T = {
  ready: { en: 'Have these ready', es: 'Ten esto a la mano' },
  requested: { en: 'Please update the following', es: 'Por favor actualiza lo siguiente' },
  note: { en: 'Note from our team', es: 'Nota de nuestro equipo' },
  orTap: { en: 'Or tap this link:', es: 'O toca este enlace:' },
  expires: { en: (d: string) => `This link is valid for ${d} days.`, es: (d: string) => `Este enlace es válido por ${d} días.` },
  codeExpires: { en: (m: string) => `This code expires in ${m} minutes. Do not share it.`, es: (m: string) => `Este código vence en ${m} minutos. No lo compartas.` },
  questions: { en: 'Questions? Text us at', es: '¿Preguntas? Envíanos un mensaje de texto al' },
  legal: {
    en: `You are getting this email because you applied to or work with ${COMPANY}. If this was not you, you can ignore it.`,
    es: `Recibes este correo porque solicitaste empleo o trabajas con ${COMPANY}. Si no fuiste tú, puedes ignorarlo.`,
  },
  legalInvite: {
    en: `You are getting this email because your information is on file with ${COMPANY}.`,
    es: `Recibes este correo porque tus datos están registrados con ${COMPANY}.`,
  },
  unsubscribe: { en: 'Unsubscribe from job emails', es: 'Dejar de recibir correos de vacantes' },
};

/** The fixed lines every email ends with, for the editor's "always included" list. */
export function lockedLines(key: EmailKey, lang: Lang, vars: Vars = {}): string[] {
  const def = EMAIL_DEFS[key], v = values(lang, key, vars), out: string[] = [];
  if (def.required === '{link}') out.push(`${def.cta![lang]} → {link}`);
  if (def.expiresDays) out.push(T.expires[lang](v.expires_days));
  if (key === 'verification_code') out.push(T.codeExpires[lang](v.expires_minutes || '10'));
  out.push(`${T.questions[lang]} ${v.text_number}`, COMPANY);
  if (def.bulk) out.push(COMPANY_ADDRESS, T.legalInvite[lang], `${T.unsubscribe[lang]} → {unsubscribe link}`); else out.push(T.legal[lang]);
  return out;
}

export function renderEmail(key: EmailKey, lang: Lang, stored: Partial<StoredTemplate> | null | undefined, vars: Vars, extras: Extras = {}): Rendered {
  const def = EMAIL_DEFS[key], c = contentFor(key, lang, stored), v = values(lang, key, vars);
  const smsE164 = toE164(v.text_number);
  const link = v.link ?? '';
  const safeLink = esc(encodeURI(link));

  let subject = fillLine(c.subject.replace(/\s+/g, ' '), v);
  if (subject == null) subject = def.fallbackSubject?.[lang] ?? (fillLine(def.defaults[lang].subject, v) ?? c.subject.replace(TOKEN, '').replace(/\s+/g, ' '));
  subject = subject.trim().slice(0, 200);
  const preheader = (fillLine(c.preheader.replace(/\s+/g, ' '), v) ?? '').trim();

  // ----- body: lines -> blocks
  let lines = c.body.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());
  if (def.required === '{link}' && !lines.some((l) => l.includes('{link}'))) lines.push('', '{link}');
  if (def.required === '{code}' && !lines.some((l) => l.includes('{code}'))) lines.push('', '{code}');
  const blockToken = def.block ? `{${def.block}}` : null;
  if (blockToken && !lines.some((l) => l.trim() === blockToken)) {
    const at = lines.findIndex((l) => l.trim() === '{link}');
    lines.splice(at < 0 ? lines.length : at, 0, blockToken, '');
  }

  const html: string[] = [], text: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (!para.length) return;
    const kept = para; para = [];
    if (kept.every((l) => /^- /.test(l))) {
      html.push(`<ul style="margin:0 0 16px;padding-left:22px;">${kept.map((l) => `<li style="margin-bottom:6px;">${l.slice(2)}</li>`).join('')}</ul>`);
      return;
    }
    if (kept.length > 1 && kept.every((l) => /^[^:<]{1,28}: \S/.test(l))) {
      html.push(`<div style="background:#f8fafc;border-radius:8px;padding:14px 16px;margin:0 0 16px;">${kept.map((l) => { const i = l.indexOf(': '); return `<div style="margin:2px 0;"><span style="color:#6b7280;">${l.slice(0, i)}:</span> <strong>${l.slice(i + 2)}</strong></div>`; }).join('')}</div>`);
      return;
    }
    html.push(`<p style="margin:0 0 16px;">${kept.join('<br>')}</p>`);
  };
  const listBox = (title: string, items: string[], note?: string | null) => {
    if (note && note.trim()) {
      html.push(`<div style="background:#f8fafc;border-left:4px solid #1d4ed8;border-radius:8px;padding:14px 16px;margin:0 0 16px;"><div style="font-size:13px;color:#6b7280;margin-bottom:4px;">${T.note[lang]}</div><div>${esc(note.trim()).replace(/\n/g, '<br>')}</div></div>`);
      text.push(`${T.note[lang]}: ${note.trim()}`, '');
    }
    if (!items.length) return;
    html.push(`<div style="background:#f8fafc;border-radius:8px;padding:16px;margin:0 0 16px;"><div style="font-weight:700;color:#1e40af;margin-bottom:8px;">${title}</div><ul style="margin:0;padding-left:22px;">${items.map((i) => `<li style="margin-bottom:6px;">${esc(i)}</li>`).join('')}</ul></div>`);
    text.push(`${title}:`, ...items.map((i) => `- ${i}`), '');
  };

  for (const raw of lines) {
    const t = raw.trim();
    if (!t) { flush(); if (text[text.length - 1] !== '') text.push(''); continue; }
    if (t === '{link}' && def.required === '{link}') {
      flush();
      if (!link) continue; // nothing to open (a message sent without a posting)
      html.push(`<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:8px auto 12px;"><tr><td bgcolor="#1d4ed8" style="border-radius:8px;"><a href="${safeLink}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:16px 32px;font-size:17px;font-weight:700;color:#ffffff !important;text-decoration:none;font-family:${FONT};">${esc(def.cta![lang])} →</a></td></tr></table><p style="text-align:center;margin:0 0 20px;font-size:14px;color:#374151;">${T.orTap[lang]} <a href="${safeLink}" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;word-break:break-all;">${esc(link)}</a></p>`);
      text.push(`${def.cta![lang]}:`, link, '');
      // "Get directions": the person's own arrival link, which opens their map app. The street address is never printed.
      if (v.directions_link) {
        const d = esc(encodeURI(v.directions_link)), label = lang === 'es' ? 'Cómo llegar' : 'Get directions';
        html.push(`<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:0 auto 20px;"><tr><td style="border-radius:8px;border:2px solid #1d4ed8;"><a href="${d}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 28px;font-size:16px;font-weight:700;color:#1d4ed8 !important;text-decoration:none;font-family:${FONT};">${label} →</a></td></tr></table>`);
        text.push(`${label}:`, v.directions_link, '');
      }
      continue;
    }
    if (t === '{code}' && def.required === '{code}') {
      flush();
      html.push(`<div style="text-align:center;margin:8px 0 20px;"><span style="display:inline-block;background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;padding:14px 24px;font-size:30px;font-weight:700;letter-spacing:6px;color:#111827;">${esc(v.code ?? '')}</span></div>`);
      text.push(v.code ?? '', '');
      continue;
    }
    if (t === '{have_ready}') { flush(); if (def.block === 'have_ready') listBox(T.ready[lang], extras.haveReady ?? haveReadyItems(lang)); continue; }
    if (t === '{requested_items}') { flush(); if (def.block === 'requested_items') listBox(T.requested[lang], extras.requested ?? [], extras.note); continue; }
    const heading = /^# /.test(t);
    const src = heading ? t.slice(2) : t;
    const plain = fillLine(src, v);
    if (plain == null) continue; // a detail on this line is not known
    const rich = fillLine(esc(src), v, (val) => val === link && link ? `<a href="${safeLink}" style="color:#1d4ed8;word-break:break-all;">${esc(link)}</a>` : esc(val))!;
    if (heading) { flush(); html.push(`<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#1d4ed8;">${rich}</h1>`); text.push(plain.toUpperCase(), ''); continue; }
    para.push(rich); text.push(plain);
  }
  flush();

  const foot: string[] = [], footText: string[] = [];
  if (def.expiresDays) { foot.push(esc(T.expires[lang](v.expires_days))); footText.push(T.expires[lang](v.expires_days)); }
  if (key === 'verification_code') { const m = v.expires_minutes || '10'; foot.push(esc(T.codeExpires[lang](m))); footText.push(T.codeExpires[lang](m)); }
  foot.push(`${T.questions[lang]} <a href="sms:${smsE164}" style="color:#1d4ed8;font-weight:600;white-space:nowrap;">${esc(formatPhone(smsE164))}</a>`);
  footText.push(`${T.questions[lang]} ${formatPhone(smsE164)}`);
  const legal = def.bulk ? T.legalInvite[lang] : T.legal[lang];
  const unsub = def.bulk ? (v.unsubscribe_url ?? '') : '';
  const legalHtml = def.bulk
    ? `${esc(COMPANY)} · ${esc(COMPANY_ADDRESS)}<br>${esc(legal)}${unsub ? `<br><a href="${esc(encodeURI(unsub))}" style="color:#6b7280;text-decoration:underline;">${esc(T.unsubscribe[lang])}</a>` : ''}`
    : esc(legal);
  const legalText = def.bulk ? [COMPANY_ADDRESS, '', legal, ...(unsub ? [`${T.unsubscribe[lang]}: ${unsub}`] : [])] : [legal];

  const hidden = preheader ? `<div style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(preheader)}</div>` : '';
  const page = `<!DOCTYPE html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:${FONT};font-size:16px;line-height:1.55;color:#1f2937;">
${hidden}
<div style="max-width:600px;margin:0 auto;padding:16px 12px;">
  <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:24px 20px;">
    <div style="margin:0 0 16px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;">${COMPANY}</div>
    ${html.join('\n    ')}
    <div style="border-top:1px solid #e5e7eb;margin-top:8px;padding-top:16px;font-size:14px;color:#4b5563;">
      ${foot.map((f) => `<p style="margin:0 0 8px;">${f}</p>`).join('\n      ')}
      <p style="margin:12px 0 0;font-weight:700;color:#1f2937;">${COMPANY}</p>
    </div>
  </div>
  <p style="margin:12px 8px 0;font-size:12px;line-height:1.5;color:#6b7280;text-align:center;">${legalHtml}</p>
</div>
</body>
</html>`;

  const body = [...text, ...footText, '', COMPANY, ...legalText.length > 1 ? legalText : ['', ...legalText]].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject, preheader, html: page, text: body };
}

/** Sample values for the editor preview and "Send test to me". */
export function sampleVars(key: EmailKey, lang: Lang, textNumber?: string): Vars {
  const paths: Record<EmailKey, string> = {
    onboarding_link: '/onboard/sample-link', onboarding_resend: '/onboard/sample-link', onboarding_complete: '', verification_code: '',
    application_edit: '/apply/edit/sample-link', workforce_invite: '/apply/sample-link', portal_invitation: '/portal/accept-invite/sample-link',
    booked: '/confirm/sample-link', checkin_open: '/confirm/sample-link', checkin_last_call: '/confirm/sample-link', unassigned_notice: '/confirm/sample-link', leave_by: '/arrive/sample-link',
    agency_invoice_approved: '/vendor/agency/invoices', agency_portal_invite: '/vendor/agency/login',
  };
  return {
    first_name: lang === 'es' ? 'María' : 'Alex', project: 'Sample Storm Response', site: 'Sample Site #1001', city_state: 'Tampa, FL',
    position: lang === 'es' ? 'Trabajador general' : 'General Laborer', report_date: formatReportDate('2027-01-11', lang), pay: '$20/hr',
    link: paths[key] ? `https://fairfieldrg.com${paths[key]}` : '', text_number: textNumber || formatPhone(COMPANY_TEXT_E164), code: '123456', expires_minutes: '10',
    role: 'Recruiter', agency: 'Sample Staffing LLC', week_range: weekRangeUS('2026-11-30'), invoice_number: 'AINV-0042', amount: '$3,340.00', approved_by: 'Jordan Lee',
    address: '100 Sample Rd', report_time: lang === 'es' ? 'sáb 12 dic, 0600 ET' : 'Sat Dec 12, 0600 ET', deadline: lang === 'es' ? 'vie 11 dic, 1800 ET' : 'Fri Dec 11, 1800 ET',
  };
}
export const sampleExtras = (key: EmailKey, lang: Lang): Extras => key === 'application_edit'
  ? { requested: lang === 'es' ? ['Número de teléfono', 'Experiencia previa'] : ['Phone number', 'Previous experience'], note: lang === 'es' ? 'Ejemplo de nota del equipo.' : 'Sample note from the team.' }
  : {};

/** 'YYYY-MM-DD' -> "Mon, Jan 11, 2027" / "lun, 11 ene 2027", with no timezone shift. */
export function formatReportDate(ymd: string | null | undefined, lang: Lang): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd ?? ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** Monday 'YYYY-MM-DD' -> "11/30/2026 – 12/6/2026" (Monday to Sunday), with no timezone shift. */
export function weekRangeUS(weekStart: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(weekStart ?? ''));
  if (!m) return '';
  const us = (d: Date) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
  const a = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])), b = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 6));
  return `${us(a)} – ${us(b)}`;
}
