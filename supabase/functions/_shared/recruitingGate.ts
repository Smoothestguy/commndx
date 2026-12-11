// Who may receive recruiting messages (job openings, "opening near you", availability requests, invites, quick-apply,
// recruiting texts and emails): only our own contract labor and applicants. Agency personnel, customer personnel and
// office staff never do. The type is derived in the database (`personnel_kind` / `recruiting_blocked`) from existing
// links; every recruiting sender asks here before it sends. An error stops the send (fails closed).
export type PersonKind = 'contract' | 'agency' | 'customer' | 'office';
export const NOT_RECRUITABLE = 'agency, customer or office staff';
/** Null = an applicant with no worker record. */
export const recruitingAllowed = (kind: PersonKind | null | undefined) => kind == null || kind === 'contract';
/** Agency and customer personnel are onboarded by their employer: no W-9 / direct-deposit link or reminder from us. */
export const employerHandlesOnboarding = (kind: PersonKind | null | undefined) => kind === 'agency' || kind === 'customer';
/** Commute logging and travel time are for our contract labor only. */
export const commuteApplies = (kind: PersonKind | null | undefined) => kind == null || kind === 'contract';

const d10 = (p: unknown) => String(p ?? '').replace(/\D/g, '').slice(-10);
const mail = (e: unknown) => String(e ?? '').trim().toLowerCase();
export type RecruitingGate = { phone: (p: unknown) => boolean; email: (e: unknown) => boolean; personnel: (id: unknown) => boolean; applicant: (id: unknown) => boolean;
  /** True when any of the person's identifiers is blocked. */
  blocks: (o: { phone?: unknown; email?: unknown; personnelId?: unknown; applicantId?: unknown }) => boolean };
/** Pure: turns the database answer into lookups. */
export function gateFrom(data: { phones?: string[]; emails?: string[]; personnel?: string[]; applicants?: string[] } | null | undefined): RecruitingGate {
  const ph = new Set(data?.phones ?? []), em = new Set(data?.emails ?? []), pe = new Set(data?.personnel ?? []), ap = new Set(data?.applicants ?? []);
  const g = { phone: (p: unknown) => ph.has(d10(p)), email: (e: unknown) => em.has(mail(e)), personnel: (id: unknown) => !!id && pe.has(String(id)), applicant: (id: unknown) => !!id && ap.has(String(id)) };
  return { ...g, blocks: (o) => g.phone(o.phone) || g.email(o.email) || g.personnel(o.personnelId) || g.applicant(o.applicantId) };
}
// deno-lint-ignore no-explicit-any
export async function recruitingGate(db: any, o: { phones?: unknown[]; emails?: unknown[]; personnelIds?: unknown[]; applicantIds?: unknown[] }): Promise<RecruitingGate> {
  const clean = (xs: unknown[] | undefined) => [...new Set((xs ?? []).filter(Boolean).map(String))];
  const args = { p_phones: clean(o.phones), p_emails: clean(o.emails), p_personnel_ids: clean(o.personnelIds), p_applicant_ids: clean(o.applicantIds) };
  if (!args.p_phones.length && !args.p_emails.length && !args.p_personnel_ids.length && !args.p_applicant_ids.length) return gateFrom(null);
  const { data, error } = await db.rpc('recruiting_blocked', args);
  if (error) throw new Error(`Recipient type check failed: ${error.message}`);
  return gateFrom(data);
}
// deno-lint-ignore no-explicit-any
export async function personKind(db: any, personnelId: string): Promise<PersonKind | null> {
  const { data, error } = await db.rpc('personnel_kind', { p_id: personnelId });
  if (error) throw new Error(`Person type check failed: ${error.message}`);
  return (data ?? null) as PersonKind | null;
}
