// Attempt limits for personal links and codes (owner rule). The counting and the locks live in the database
// (`attempt_*` functions, numbers in `security_settings`, every lock in `attempt_locks`); this file is the thin
// caller plus the one wording every lock or wait shows. Signed-in office staff are never limited, and the site
// punch link keeps its own rules so a limit can never block a clock-in.
import { STAFF_ROLES, callerAllowed, getCaller } from './requireCaller.ts';

export * from './attemptWords.ts';
import { DEFAULT_LIMITS, type Limits } from './attemptWords.ts';

export const linkSubject = (linkHash: string) => `link:${linkHash}`;
export const contactSubject = (type: 'phone' | 'email', value: string) => `${type}:${value}`;

/** The caller's network address as the platform reports it. */
export function clientIp(req: Request): string {
  const h = req.headers;
  return (h.get('cf-connecting-ip') || (h.get('x-forwarded-for') ?? '').split(',')[0] || h.get('x-real-ip') || '').trim().slice(0, 64);
}

/** True when the bearer token is a signed-in session (not the public key), read without a network call. */
export function looksSignedIn(authorization: string | null): boolean {
  try {
    const part = (authorization ?? '').replace(/^Bearer\s+/i, '').split('.')[1];
    if (!part) return false;
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'authenticated' && typeof payload?.sub === 'string';
  } catch { return false; }
}
/** Office staff testing a link are never limited. The session is verified, not just read. */
export async function staffExempt(req: Request): Promise<boolean> {
  if (!looksSignedIn(req.headers.get('Authorization'))) return false;
  try { const c = await getCaller(req); return !!c && !c.service && callerAllowed(c, STAFF_ROLES); } catch { return false; }
}

// deno-lint-ignore no-explicit-any
type Db = any;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
async function call(db: Db, fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data;
}
export async function limits(db: Db): Promise<Limits> { return { ...DEFAULT_LIMITS, ...((await call(db, 'attempt_limits', {})) ?? {}) }; }
/** Seconds left on a live lock (0 = none). scope: 'code' for wrong codes, 'open' for page opens. */
export async function lockWait(db: Db, scope: 'code' | 'open', subjects: string[]): Promise<number> { return num(await call(db, 'attempt_check', { p_scope: scope, p_subjects: subjects })); }
export type Who = { kind?: string | null; contact?: string | null; personType?: 'personnel' | 'applicant' | null; personId?: string | null };
/** Counts one wrong code; `wait` > 0 means this try locked the link or phone. */
export async function wrongTry(db: Db, subjects: string[], ip: string, who: Who): Promise<{ wait: number; left: number }> {
  const d = await call(db, 'attempt_wrong', { p_subjects: subjects, p_ip: ip, p_link_kind: who.kind ?? null, p_contact: who.contact ?? null, p_person_type: who.personType ?? null, p_person_id: who.personId ?? null });
  return { wait: num(d?.wait), left: num(d?.left) };
}
/** Counts one code send for a phone or email; seconds to wait when over the hour or day limit. */
export async function sendWait(db: Db, subject: string, ip: string): Promise<number> { return num(await call(db, 'attempt_send', { p_subject: subject, p_ip: ip })); }
/** Counts one page open for a link; seconds to wait when over the limit (that also writes the lock log). */
export async function openWait(db: Db, subject: string, ip: string, who: Who): Promise<number> {
  return num(await call(db, 'attempt_open', { p_subject: subject, p_ip: ip, p_link_kind: who.kind ?? null, p_contact: who.contact ?? null, p_person_type: who.personType ?? null, p_person_id: who.personId ?? null }));
}
/** Counts one contact check for a network address and/or device. */
export async function lookupWait(db: Db, subjects: string[], ip: string): Promise<number> { return subjects.length ? num(await call(db, 'attempt_lookup', { p_subjects: subjects, p_ip: ip })) : 0; }
/** A correct code clears that person's counters. Never fails the request it follows. */
export async function clearCounters(db: Db, subjects: string[]): Promise<void> {
  try { await call(db, 'attempt_clear', { p_subjects: subjects }); } catch (e) { console.error('[attempt-limits] clear failed', (e as { code?: string })?.code); }
}
