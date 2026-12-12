// Keeps the "connect an assistant" approval page reachable across sign-in, whatever sign-in method is used.
const KEY = "oauth:return";
const CONSENT = "/.lovable/oauth/consent";
const MAX_AGE_MS = 15 * 60 * 1000;

export function oauthReturnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  const origin = "https://app.invalid";
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith("//")) return "/";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/";
  }
}

/** Only the approval page may be remembered; anything else is ignored. */
export function consentReturnPath(value: unknown): string | null {
  const path = oauthReturnPath(value);
  return path === CONSENT || path.startsWith(CONSENT + "?") ? path : null;
}

export function rememberOAuthReturn(value: unknown, now = Date.now()): boolean {
  const path = consentReturnPath(value);
  if (!path) return false;
  try { sessionStorage.setItem(KEY, JSON.stringify({ path, at: now })); } catch { return false; }
  return true;
}

export function takeOAuthReturn(now = Date.now()): string | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const saved = JSON.parse(raw) as { path?: unknown; at?: unknown };
    if (typeof saved.at !== "number" || now - saved.at > MAX_AGE_MS || now < saved.at) return null;
    return consentReturnPath(saved.path);
  } catch {
    return null;
  }
}
