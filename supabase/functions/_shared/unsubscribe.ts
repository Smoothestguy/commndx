// Signed unsubscribe links for job-opening emails. The link carries the address and a signature made with a
// server-only secret, so it works without signing in and cannot be forged for someone else's address.
const enc = new TextEncoder();
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const norm = (email: string) => email.trim().toLowerCase();

async function sign(email: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`unsub:v1:${norm(email)}`)));
  return b64u(mac.slice(0, 24));
}

/** The page link (shown in the email) and the one-click address (mail apps post to it), or null when not configured. */
export async function unsubscribeLinks(email: string, siteUrl: string, secret = Deno.env.get('UNSUBSCRIBE_SECRET') ?? '',
  functionsUrl = `${Deno.env.get('SUPABASE_URL') ?? ''}/functions/v1`): Promise<{ page: string; oneClick: string } | null> {
  if (!secret || !email.trim()) return null;
  const q = `e=${b64u(enc.encode(norm(email)))}&t=${await sign(email, secret)}`;
  return { page: `${siteUrl}/unsubscribe?${q}`, oneClick: `${functionsUrl}/email-unsubscribe?${q}` };
}

/** The address a link was made for, or null when the link is not ours. */
export async function verifyUnsubscribe(e: string | null, t: string | null, secret = Deno.env.get('UNSUBSCRIBE_SECRET') ?? ''): Promise<string | null> {
  if (!secret || !e || !t || e.length > 400 || t.length > 64) return null;
  let email: string;
  try { email = new TextDecoder().decode(fromB64u(e)); } catch { return null; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const want = await sign(email, secret);
  if (want.length !== t.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ t.charCodeAt(i);
  return diff === 0 ? norm(email) : null;
}

/** "j•••@gmail.com" */
export const maskEmail = (email: string) => { const [u, d] = email.split('@'); return `${u.slice(0, 1)}•••@${d}`; };
