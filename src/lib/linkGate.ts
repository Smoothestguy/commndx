// Browser side of the personal-link rule: a link alone shows only the job and the masked last 4 digits. After
// the person enters the code sent to the phone on file, the server returns a random device key. It is kept in
// this browser's storage (never in the link) and sent with later requests, so the next tap skips the code for
// 14 days. The key reveals nothing by itself and the server stores only its hash.
import { supabase } from "@/integrations/supabase/client";

export type LinkKind = "invite" | "apply_link" | "quick" | "confirm" | "profile" | "edit" | "onboarding" | "punch" | "timesheet" | "document";
export type LinkLock = { locked: true; channel: "sms" | "email" | null; hint: string | null };
const KEY = "frg-link-devices";
const MAX_KEYS = 8;

type Store = Pick<Storage, "getItem" | "setItem">;
const store = (s?: Store): Store | null => { try { return s ?? localStorage; } catch { return null; } };

export function readDevices(s?: Store): string[] {
  try {
    const v = JSON.parse(store(s)?.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.length >= 20 && x.length <= 100).slice(0, MAX_KEYS) : [];
  } catch { return []; }
}
/** Newest first; a shared phone can hold a few people's keys. */
export function rememberDevice(key: string, s?: Store) {
  try { store(s)?.setItem(KEY, JSON.stringify([key, ...readDevices(s).filter((k) => k !== key)].slice(0, MAX_KEYS))); } catch { /* storage unavailable: the code is asked again next time */ }
}
/**
 * This phone's own punch key. The first successful punch on a worker's link remembers it for that worker
 * (silently, no code); from then on another phone must enter a texted code. Sent first, before verified keys.
 */
const PUNCH_KEY = "frg-punch-device";
export function punchDevices(s?: Store): string[] {
  let own = "";
  try {
    own = store(s)?.getItem(PUNCH_KEY) || "";
    if (own.length < 20 || own.length > 100) {
      const b = new Uint8Array(24); crypto.getRandomValues(b);
      own = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      store(s)?.setItem(PUNCH_KEY, own);
      // Storage that does not keep the key (private mode) would bind a key this phone forgets: send none.
      if (store(s)?.getItem(PUNCH_KEY) !== own) own = "";
    }
  } catch { own = ""; }
  return [...(own ? [own] : []), ...readDevices(s)].slice(0, MAX_KEYS);
}
export const isLocked = (v: unknown): v is LinkLock => !!v && typeof v === "object" && (v as { locked?: unknown }).locked === true;

export type StartResult = { sent: true; challenge_id: string; channel: "sms" | "email"; hint: string } | { sent: false; reason: "rate_limited" | "unavailable" | "no_contact" | "undeliverable" };
export async function startLinkCode(kind: LinkKind, token: string, lang: "en" | "es"): Promise<StartResult> {
  const { data, error } = await supabase.functions.invoke("link-verify", { body: { action: "start", kind, token, lang } });
  if (error || !data) return { sent: false, reason: "unavailable" };
  return data as StartResult;
}
export type CheckResult = { verified: true } | { verified: false; reason: "wrong_code" | "expired" | "too_many_attempts" | "invalid"; attempts_left?: number };
export async function checkLinkCode(challenge_id: string, code: string): Promise<CheckResult> {
  const { data, error } = await supabase.functions.invoke("link-verify", { body: { action: "check", challenge_id, code } });
  if (error || !data) return { verified: false, reason: "invalid" };
  if (data.verified && data.device) { rememberDevice(String(data.device)); return { verified: true }; }
  return data as CheckResult;
}

/** Every word of the code step, one language at a time. */
export const GATE_TEXT = {
  en: {
    continueAs: (h: string) => `Continue as •••-${h}`, continueEmail: (h: string) => `Continue as ${h}`,
    why: "This link was sent to one person. To protect them, we send a quick code before showing anything personal.",
    willText: (h: string) => `We'll text a 6-digit code to the number ending in ${h}.`, willEmail: (h: string) => `We'll email a 6-digit code to ${h}.`,
    sending: "Sending code…", codeLabel: "6-digit code", sentSms: (h: string) => `Code sent to •••-${h}. It may take a few seconds.`, sentEmail: (h: string) => `Code sent to ${h}.`,
    verify: "Continue", checking: "Checking…", resend: "Send a new code",
    wrong: (n?: number) => (n ? `That code is not right. ${n} ${n === 1 ? "try" : "tries"} left.` : "That code is not right."),
    expired: "That code expired. Send a new one.", tooMany: "Too many tries. Send a new code.",
    rateLimited: "Too many codes were requested for this link. Try again in an hour.",
    undeliverable: "We couldn't send a code to the contact on file.", unavailable: "This link is no longer active.",
    noContact: "We can't verify this link online.", call: "Text us at", notMe: "Not me — apply as someone else", notMeShort: "Not me",
    remembered: (days: number) => `This device will be remembered for ${days} days.`,
  },
  es: {
    continueAs: (h: string) => `Continuar como •••-${h}`, continueEmail: (h: string) => `Continuar como ${h}`,
    why: "Este enlace se envió a una sola persona. Para protegerla, enviamos un código rápido antes de mostrar algo personal.",
    willText: (h: string) => `Enviaremos un código de 6 dígitos por mensaje al número que termina en ${h}.`, willEmail: (h: string) => `Enviaremos un código de 6 dígitos a ${h}.`,
    sending: "Enviando código…", codeLabel: "Código de 6 dígitos", sentSms: (h: string) => `Código enviado al •••-${h}. Puede tardar unos segundos.`, sentEmail: (h: string) => `Código enviado a ${h}.`,
    verify: "Continuar", checking: "Verificando…", resend: "Enviar un código nuevo",
    wrong: (n?: number) => (n ? `Ese código no es correcto. Te ${n === 1 ? "queda 1 intento" : `quedan ${n} intentos`}.` : "Ese código no es correcto."),
    expired: "Ese código venció. Envía uno nuevo.", tooMany: "Demasiados intentos. Envía un código nuevo.",
    rateLimited: "Se pidieron demasiados códigos para este enlace. Inténtalo de nuevo en una hora.",
    undeliverable: "No pudimos enviar un código al contacto registrado.", unavailable: "Este enlace ya no está activo.",
    noContact: "No podemos verificar este enlace en línea.", call: "Envíanos un mensaje al", notMe: "No soy yo — aplicar como otra persona", notMeShort: "No soy yo",
    remembered: (days: number) => `Recordaremos este dispositivo por ${days} días.`,
  },
} as const;

/** How long a verified device is remembered, by link kind (the server decides; this is only for the notice). */
export const rememberDays = (kind: LinkKind) => (kind === "punch" ? 180 : kind === "timesheet" || kind === "document" ? 90 : 14);
