// Shared helpers for one-tap repeat applies. Every shortcut ends by inserting a normal fresh verified
// phone proof (purpose 'apply'), so lookup-applicant and submit_public_application stay unchanged.

export const DEVICE_TTL_DAYS = 180;
export const LINK_TTL_HOURS = 72;
export const MAX_JOBS_IN_REPLY = 3;
export const PROOF_SEND_STATUSES = ['device', 'sms_link'] as const;

export function randomToken(bytes = 16): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(value: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function normPhone(p: string | null | undefined): string | null {
  let d = (p ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d.length === 10 ? d : null;
}

export const maskPhone = (p: string) => `(XXX) XXX-${p.slice(-4)}`;

// deno-lint-ignore no-explicit-any
export async function insertPhoneProof(db: any, phone: string, source: typeof PROOF_SEND_STATUSES[number]): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date();
  const { error } = await db.from('contact_verification_codes').insert({
    id, contact_type: 'phone', contact: phone, purpose: 'apply',
    code_hash: await sha256Hex(randomToken(32)), // no code exists; unguessable placeholder
    expires_at: new Date(now.getTime() + 30 * 60_000).toISOString(),
    verified_at: now.toISOString(), send_status: source,
  });
  if (error) throw error;
  return id;
}

const KEYWORDS = new Set(['JOBS', 'JOB', 'TRABAJO', 'TRABAJOS']);
/** Exact keyword only (trimmed, case-insensitive); anything else is a normal conversation message. */
export const isJobsKeyword = (body: string | null | undefined) => KEYWORDS.has((body ?? '').trim().toUpperCase());

export const NO_JOBS_TEXT = "No open jobs right now. We'll text you when there are. / No hay trabajos abiertos ahora. Te avisaremos cuando haya.";

export type JobsDecision = { reply: null; reason: 'not_keyword' | 'opted_out' } | { reply: string; reason: 'jobs' | 'no_jobs' };

/** Pure decision for the JOBS auto-reply; opted-out numbers never get a reply. */
export function decideJobsReply(input: { body: string; optedOut: boolean; links: { title: string; url: string }[] }): JobsDecision {
  if (!isJobsKeyword(input.body)) return { reply: null, reason: 'not_keyword' };
  if (input.optedOut) return { reply: null, reason: 'opted_out' };
  const links = input.links.slice(0, MAX_JOBS_IN_REPLY);
  if (!links.length) return { reply: NO_JOBS_TEXT, reason: 'no_jobs' };
  const lines = links.map((l) => `${l.title}: ${l.url}`);
  return { reply: `Open jobs / Trabajos abiertos:\n${lines.join('\n')}\nLinks expire in 72h / Vencen en 72h.`, reason: 'jobs' };
}

export const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export const twiml = (message?: string | null) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response>${message ? `<Message>${xmlEscape(message)}</Message>` : ''}</Response>`;

/** Twilio request signature: base64(HMAC-SHA1(authToken, url + sorted key/value pairs)). */
export async function twilioSignature(authToken: string, url: string, params: Record<string, string>): Promise<string> {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(authToken), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
