// Browser side of the assistant: three audiences, one server function. The browser only sends the question;
// who is asking, what they may see and every lookup are decided on the server.
import { supabase } from "@/integrations/supabase/client";

export type AssistantLink = { path: string; label: string };
export type AssistantReply = { content: string; links: AssistantLink[]; actions?: { type: "navigate"; path: string }[]; chat_id?: string | null; unavailable?: string };
export const COMPANY_TEXT_LINE = "(855) 501-5395";
/** In-app paths only (the same rule the server applies). */
export const safePath = (p: unknown): string | null => typeof p === "string" && /^\/[A-Za-z0-9\-_/?=&.%:#]*$/.test(p) && !p.startsWith("//") && p.length <= 200 ? p : null;

export type Piece = { kind: "text" | "bold" | "link" | "break"; text?: string; path?: string };
/** Turns an answer into plain pieces: **bold**, [label](/in-app/path) and line breaks. Anything else stays text, so nothing in an answer can run as code or point outside the app. */
export function answerPieces(content: string): Piece[] {
  const out: Piece[] = [];
  content.split("\n").forEach((line, n) => {
    if (n) out.push({ kind: "break" });
    let rest = line.replace(/^#{1,4}\s+/, "").replace(/`([^`]*)`/g, "$1");
    const re = /\*\*([^*]+)\*\*|\[([^\]]{1,80})\]\(([^)\s]{1,200})\)/;
    for (let m = re.exec(rest); m; m = re.exec(rest)) {
      if (m.index) out.push({ kind: "text", text: rest.slice(0, m.index) });
      if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
      else { const path = safePath(m[3]); out.push(path ? { kind: "link", text: m[2], path } : { kind: "text", text: m[2] }); }
      rest = rest.slice(m.index + m[0].length);
    }
    if (rest) out.push({ kind: "text", text: rest });
  });
  return out;
}

const fail = (lang: "en" | "es"): AssistantReply => ({ links: [], unavailable: "error", content: lang === "es"
  ? `El asistente no está disponible en este momento. Envía un mensaje de texto al ${COMPANY_TEXT_LINE}.`
  : `The assistant is unavailable right now. Please text us at ${COMPANY_TEXT_LINE}.` });
async function call(body: Record<string, unknown>, lang: "en" | "es"): Promise<AssistantReply> {
  try {
    const { data, error } = await supabase.functions.invoke("ai-assistant", { body });
    if (error || !data || typeof data.content !== "string") return fail(lang);
    return data as AssistantReply;
  } catch { return fail(lang); }
}
export const askStaff = (message: string, chat_id: string | null) => call({ action: "chat", audience: "staff", message, ...(chat_id ? { chat_id } : {}) }, "en");
export const askWorker = (message: string, chat_id: string | null, lang: "en" | "es") => call({ action: "chat", audience: "worker", message, lang, ...(chat_id ? { chat_id } : {}) }, lang);

const DEVICE_KEY = "frg-help-device";
/** A random id kept in this browser, used only to limit how many questions one device can ask. */
export function helpDevice(): string {
  try {
    let v = localStorage.getItem(DEVICE_KEY) || "";
    if (v.length < 16) { const b = new Uint8Array(16); crypto.getRandomValues(b); v = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); localStorage.setItem(DEVICE_KEY, v); }
    return v;
  } catch { return "no-storage-device"; }
}
export const askApplicant = (messages: { role: "user" | "assistant"; content: string }[], lang: "en" | "es") =>
  call({ action: "ask", device: helpDevice(), lang, messages: messages.slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 600) })) }, lang);

export async function workerHistory(): Promise<{ chat_id: string | null; messages: { id: string; role: "user" | "assistant"; content: string; links: AssistantLink[] }[] }> {
  const { data, error } = await supabase.functions.invoke("ai-assistant", { body: { action: "history", audience: "worker" } });
  if (error || !data) return { chat_id: null, messages: [] };
  return data;
}
export async function deleteWorkerChat(): Promise<boolean> { const { data, error } = await supabase.functions.invoke("ai-assistant", { body: { action: "delete_chat", audience: "worker" } }); return !error && !!data?.deleted; }
export async function askStaffToCall(reason: string): Promise<boolean> { const { data, error } = await supabase.functions.invoke("ai-assistant", { body: { action: "call_me", reason: reason.slice(0, 200) } }); return !error && !!data?.sent; }

let statusAt = 0, statusReq: Promise<{ worker: boolean; applicant: boolean }> | null = null;
/** Whether the owner has switched worker / applicant help on. Any failure counts as off, so a Help button never shows for help that cannot answer. */
export function helpStatus(): Promise<{ worker: boolean; applicant: boolean }> {
  if (!statusReq || Date.now() - statusAt > 5 * 60_000) {
    statusAt = Date.now();
    statusReq = supabase.functions.invoke("ai-assistant", { body: { action: "status" } })
      .then(({ data, error }) => ({ worker: !error && data?.worker === true, applicant: !error && data?.applicant === true }))
      .catch(() => ({ worker: false, applicant: false }));
  }
  return statusReq;
}

/** Every word of the worker and applicant help, one language at a time. */
export const HELP_TEXT = {
  en: {
    workerTitle: "Help", workerIntro: "Ask about your onboarding, your assignment, or how check-in and arrival work.", applyTitle: "Need help?", applyIntro: "Ask how to apply, what you need, or what to do if the code doesn't arrive.",
    placeholder: "Type your question", send: "Send", thinking: "Looking that up…", open: "Help", close: "Close",
    callMe: "Ask staff to call me", callReason: "What do you need help with? (optional)", callSent: "Staff were notified and will call you.", callFailed: `We couldn't notify staff. Text us at ${COMPANY_TEXT_LINE}.`,
    deleteChat: "Delete my chat", deleted: "Your chat was deleted.", privacy: "Answers are automated. Don't type ID or bank numbers here.",
    examplesWorker: ["What is my next step?", "Where and when do I report?", "Was my code sent?"], examplesApply: ["How do I apply?", "What documents do I need?", "I didn't get the code"],
  },
  es: {
    workerTitle: "Ayuda", workerIntro: "Pregunta sobre tu registro, tu asignación o cómo funcionan la confirmación y la llegada.", applyTitle: "¿Necesitas ayuda?", applyIntro: "Pregunta cómo aplicar, qué necesitas o qué hacer si no llega el código.",
    placeholder: "Escribe tu pregunta", send: "Enviar", thinking: "Buscando…", open: "Ayuda", close: "Cerrar",
    callMe: "Pedir que me llamen", callReason: "¿Con qué necesitas ayuda? (opcional)", callSent: "Avisamos al personal y te llamarán.", callFailed: `No pudimos avisar al personal. Envía un mensaje de texto al ${COMPANY_TEXT_LINE}.`,
    deleteChat: "Borrar mi chat", deleted: "Tu chat fue borrado.", privacy: "Las respuestas son automáticas. No escribas aquí números de identificación ni de banco.",
    examplesWorker: ["¿Cuál es mi siguiente paso?", "¿Dónde y cuándo me presento?", "¿Se envió mi código?"], examplesApply: ["¿Cómo aplico?", "¿Qué documentos necesito?", "No me llegó el código"],
  },
} as const;
