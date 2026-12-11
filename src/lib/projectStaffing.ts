// Project page → Staffing tab: postings grouped by site with their application counts. The counts come from the
// database (`project_staffing_summary`, the same rules as the Applications lists); this file only groups them,
// flags possible duplicates and builds the links into Staffing → Applications. No I/O.
export type SPosting = { id: string; title: string; is_open: boolean; request_id: string; location_id: string | null; new: number; needs_info: number; approved: number; pending_onboarding: number };
export type SRoster = { location_id: string; active: number; pending: number };
export type StaffingRow = SPosting & { duplicate: boolean };
export type StaffingBlock = { locationId: string | null; postings: StaffingRow[]; open: number; fresh: number; needsInfo: number; approved: number; pending: number; rosterActive: number; rosterPending: number };
export type StaffingTotals = { open: number; fresh: number; approved: number };

const titleKey = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * One block per site that has postings (in the given site order), then "No site yet" (locationId null).
 * Open postings always show; a closed one shows only while it still has applications.
 * "Possible duplicate" = an open posting whose title equals another open posting's title on this project.
 */
export function staffingView(postings: SPosting[], rosters: SRoster[], siteOrder: string[]): { blocks: StaffingBlock[]; totals: StaffingTotals } {
  const openTitles = new Map<string, number>();
  for (const p of postings) if (p.is_open) openTitles.set(titleKey(p.title), (openTitles.get(titleKey(p.title)) ?? 0) + 1);
  const shown: StaffingRow[] = postings
    .filter((p) => p.is_open || p.new + p.needs_info + p.approved + p.pending_onboarding > 0)
    .map((p) => ({ ...p, duplicate: p.is_open && (openTitles.get(titleKey(p.title)) ?? 0) > 1 }))
    .sort((a, b) => Number(b.is_open) - Number(a.is_open) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  const roster = new Map(rosters.map((r) => [r.location_id, r]));
  const extra = [...new Set(shown.map((r) => r.location_id).filter((id): id is string => !!id && !siteOrder.includes(id)))];
  const blocks = [...siteOrder, ...extra, null].map((locationId) => {
    const list = shown.filter((r) => r.location_id === locationId);
    const sum = (k: "new" | "needs_info" | "approved" | "pending_onboarding") => list.reduce((n, r) => n + r[k], 0);
    const r = locationId ? roster.get(locationId) : undefined;
    return { locationId, postings: list, open: list.filter((x) => x.is_open).length, fresh: sum("new"), needsInfo: sum("needs_info"), approved: sum("approved"), pending: sum("pending_onboarding"), rosterActive: r?.active ?? 0, rosterPending: r?.pending ?? 0 };
  }).filter((b) => b.postings.length > 0);
  return { blocks, totals: { open: shown.filter((r) => r.is_open).length, fresh: shown.reduce((n, r) => n + r.new, 0), approved: shown.reduce((n, r) => n + r.approved, 0) } };
}

/** The one-line summary kept on the Locations tab: "7 postings · 115 new · 58 approved". */
export const staffingLine = (t: StaffingTotals) => `${t.open} ${t.open === 1 ? "posting" : "postings"} · ${t.fresh} new · ${t.approved} approved`;

/** Link into Staffing → Applications, filtered to a project, a site or one posting. */
export function applicationsHref(f: { project?: string | null; location?: string | null; posting?: string | null }): string {
  const q = new URLSearchParams();
  if (f.project) q.set("project", f.project);
  if (f.location) q.set("location", f.location);
  if (f.posting) q.set("posting", f.posting);
  const s = q.toString();
  return `/staffing/applications${s ? `?${s}` : ""}`;
}
