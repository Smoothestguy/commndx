// One outbound text through Twilio. Callers decide who may be texted (consent, opt-out) before calling this.
export const toE164 = (raw: string | null | undefined): string | null => {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  return null;
};

/** `mediaUrl`: one photo (MMS), a link the phone company can fetch. */
export async function sendText(to: string, text: string, mediaUrl?: string | null): Promise<{ ok: boolean; sid: string | null; error: string | null; code?: number }> {
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), token = Deno.env.get('TWILIO_AUTH_TOKEN'), from = Deno.env.get('TWILIO_PHONE_NUMBER');
  if (!sid || !token || !from) return { ok: false, sid: null, error: 'Texting is not configured' };
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: text, ...(mediaUrl ? { MediaUrl: mediaUrl } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, sid: null, error: data?.message ?? `HTTP ${res.status}`, code: data?.code };
    return { ok: true, sid: data?.sid ?? null, error: null };
  } catch (e) {
    return { ok: false, sid: null, error: String(e) };
  }
}

export const siteUrl = () => (Deno.env.get('SITE_URL') || 'https://fairfieldrg.com').replace(/\/$/, '');

/** Admin or manager from the request's bearer token; null otherwise. */
// deno-lint-ignore no-explicit-any
export async function staffUser(req: Request, db: any): Promise<{ id: string; email: string } | null> {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const { data: { user }, error } = await db.auth.getUser(auth.replace('Bearer ', ''));
  if (error || !user) return null;
  const { data: roles } = await db.from('user_roles').select('role').eq('user_id', user.id);
  if (!roles?.some((r: { role: string }) => ['admin', 'manager'].includes(r.role))) return null;
  return { id: user.id, email: user.email ?? '' };
}
