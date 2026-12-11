import { supabase } from "@/integrations/supabase/client";

export type ContactType = "email" | "phone";
export type VerificationContext =
  | { kind: "onboarding"; token: string; devices?: string[] }
  | { kind: "registration"; invite_token?: string }
  | { kind: "apply"; posting_id: string; posting_token?: string; agency_token?: string };

export type SendFailure = "rate_limited" | "locked" | "unavailable" | "link_locked" | "link_inactive" | "network" | "error";
export type SendResult = { sent: true; verification_id: string } | { sent: false; reason: SendFailure; minutes?: number };
export type VerifyResult = { verified: true; proof_id: string } | { verified: false; reason: string; attempts_left?: number; minutes?: number };

export const normalizeEmail = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
export const normalizePhone = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "").slice(-10);

/** What the code dialog says when a code could not be sent, and its two buttons. One language at a time, or both. */
export const SEND_TEXT = {
  en: {
    network: "We couldn't send the code. Check your connection and try again.",
    error: "Something went wrong. Try again.",
    link_locked: "This page needs to be reloaded before we can send a code. Tap Reload. Your answers stay on this phone; you may need to sign again.",
    link_inactive: "This link is no longer active. Ask us for a new one.",
    tryAgain: "Try again", reload: "Reload",
  },
  es: {
    network: "No pudimos enviar el código. Revisa tu conexión e inténtalo de nuevo.",
    error: "Algo salió mal. Inténtalo de nuevo.",
    link_locked: "Hay que recargar esta página antes de enviar el código. Toca Recargar. Tus respuestas se quedan en este teléfono; quizá tengas que firmar de nuevo.",
    link_inactive: "Este enlace ya no está activo. Pídenos uno nuevo.",
    tryAgain: "Intentar de nuevo", reload: "Recargar",
  },
} as const;
export const sendText = (lang?: "en" | "es") => lang ? SEND_TEXT[lang]
  : Object.fromEntries(Object.keys(SEND_TEXT.en).map((k) => [k, `${SEND_TEXT.en[k as keyof typeof SEND_TEXT.en]} / ${SEND_TEXT.es[k as keyof typeof SEND_TEXT.es]}`])) as Record<keyof typeof SEND_TEXT.en, string>;

type Invoke = (body: unknown) => Promise<{ data: unknown; error: unknown }>;
const invokeSend: Invoke = (body) => supabase.functions.invoke("contact-verification", { body });
export const SEND_RETRY_WAITS_MS = [1000, 3000];
const KNOWN: SendFailure[] = ["rate_limited", "locked", "unavailable", "link_locked", "link_inactive"];

/**
 * A send failure never blocks the worker: the UI offers Try again and "I can't get the code". A network problem or a
 * server error (5xx) is retried twice with a pause before anything is shown; a refusal (4xx, or a reason in the
 * answer) is not retried because asking again gives the same answer.
 */
export async function sendContactCode(context: VerificationContext, contact_type: ContactType, contact: string, lang: "en" | "es" = "en",
  opts: { step?: number; invoke?: Invoke; wait?: (ms: number) => Promise<void> } = {}): Promise<SendResult> {
  const invoke = opts.invoke ?? invokeSend, wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 0; ; attempt++) {
    let status: number | null = null;
    try {
      const { data, error } = await invoke({ action: "send", context, contact_type, contact, lang, ...(opts.step ? { step: opts.step } : {}) });
      const d = data as { sent?: boolean; verification_id?: string; reason?: string; minutes?: number } | null;
      if (!error && d?.sent === true && d.verification_id) return { sent: true, verification_id: d.verification_id };
      if (!error && d?.sent === false) return { sent: false, reason: KNOWN.includes(d.reason as SendFailure) ? (d.reason as SendFailure) : "error", ...(typeof d.minutes === "number" ? { minutes: d.minutes } : {}) };
      const s = (error as { context?: { status?: unknown } } | null)?.context?.status;
      status = typeof s === "number" ? s : null;
    } catch { status = null; }
    if (status !== null && status < 500) return { sent: false, reason: "error" };
    if (attempt >= SEND_RETRY_WAITS_MS.length) return { sent: false, reason: "network" };
    await wait(SEND_RETRY_WAITS_MS[attempt]);
  }
}

export async function verifyContactCode(verification_id: string, code: string): Promise<VerifyResult> {
  try {
    const { data, error } = await supabase.functions.invoke("contact-verification", { body: { action: "verify", verification_id, code } });
    if (error || !data) return { verified: false, reason: "error" };
    return data as VerifyResult;
  } catch { return { verified: false, reason: "error" }; }
}

/** Which contacts the worker must confirm: the link's own channel is proven when unchanged. */
export function contactsNeedingCode(linkChannel: "email" | "sms" | null, original: { email?: string | null; phone?: string | null }, current: { email?: string | null; phone?: string | null }) {
  const emailProven = linkChannel === "email" && !!normalizeEmail(current.email) && normalizeEmail(current.email) === normalizeEmail(original.email);
  const phoneProven = linkChannel === "sms" && !!normalizePhone(current.phone) && normalizePhone(current.phone) === normalizePhone(original.phone);
  return { email: !emailProven && !!normalizeEmail(current.email), phone: !phoneProven && normalizePhone(current.phone).length === 10, emailProven, phoneProven };
}
