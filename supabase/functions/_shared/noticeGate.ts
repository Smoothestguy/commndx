// Agency and customer personnel (people employed by a staffing agency or by the customer) get project notices only
// while they are active or pending on that project's or site's roster, and nothing after they are unassigned from the
// project. The rule lives in the database (`project_notice_blocked`); every sender of a text, email or in-app notice to
// a worker asks here right before it sends. Our own contract labor is never blocked by this. An error stops the send.
export const NOTICE_SKIP = 'agency or customer personnel: not on this roster';
export type NoticeContext = { projectId?: string | null; locationId?: string | null };

/** Pure: the ids the database answered with, as a lookup. */
export const blockedSet = (data: unknown): Set<string> => new Set(Array.isArray(data) ? data.map(String) : []);

/** Who must not get this message. With no project or site named (a direct message), "on any roster right now" applies. */
// deno-lint-ignore no-explicit-any
export async function noticeBlocked(db: any, personnelIds: unknown[], ctx: NoticeContext = {}): Promise<Set<string>> {
  const ids = [...new Set((personnelIds ?? []).filter(Boolean).map(String))];
  if (!ids.length) return new Set();
  const { data, error } = await db.rpc('project_notice_blocked', { p_personnel_ids: ids, p_project_id: ctx.projectId ?? null, p_location_id: ctx.locationId ?? null });
  if (error) throw new Error(`Roster check failed: ${error.message}`);
  return blockedSet(data);
}

// The one exception (owner, Dec 11 2026): a timesheet signature request may still go out for 7 days after the person
// left the project, and only for days they actually worked there. Everything else stays blocked.
export const SIGNATURE_GRACE_DAYS = 7;

/** Pure: did the person leave no more than 7 days ago? A missing, unreadable or future date never qualifies. */
export const withinSignatureGrace = (leftAt: unknown, now = Date.now()): boolean => {
  const t = typeof leftAt === 'string' ? Date.parse(leftAt) : NaN;
  return Number.isFinite(t) && t <= now && now - t <= SIGNATURE_GRACE_DAYS * 86400000;
};

/** Of the people the roster rule blocks at this site, those still inside the 7-day signature window. */
// deno-lint-ignore no-explicit-any
export async function signatureGrace(db: any, blocked: Iterable<string>, locationId: string, now = Date.now()): Promise<Set<string>> {
  const ids = [...new Set(blocked)];
  if (!ids.length) return new Set();
  const { data, error } = await db.rpc('timesheet_signature_left_at', { p_personnel_ids: ids, p_location_id: locationId });
  if (error) throw new Error(`Roster check failed: ${error.message}`);
  // deno-lint-ignore no-explicit-any
  return new Set((Array.isArray(data) ? data : []).filter((r: any) => withinSignatureGrace(r?.left_at, now)).map((r: any) => String(r.personnel_id)));
}
