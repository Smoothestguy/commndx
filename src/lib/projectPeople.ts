// Project People tab: who is still in recruiting and who is assigned. One place decides, so the two counts,
// the lists and the "Approved – not assigned" rows always agree. No I/O.
import { foldUnderApproved, tabOf } from "./applicationTabs";

export type PeopleSegment = "recruiting" | "assigned";
export const SEGMENT_KEY = "project-people-segment";
/** Remembered per device; Assigned when nothing (or nothing readable) is saved. */
export function readSegment(): PeopleSegment {
  try { return localStorage.getItem(SEGMENT_KEY) === "recruiting" ? "recruiting" : "assigned"; } catch { return "assigned"; }
}
export function saveSegment(s: PeopleSegment): void {
  try { localStorage.setItem(SEGMENT_KEY, s); } catch { /* private mode: the choice lasts for this visit only */ }
}

export type PPosting = { id: string; title: string; is_open: boolean; request_id: string; location_id: string | null };
export type PApp = { id: string; job_posting_id: string | null; status: string; applicant_id: string; first_name?: string | null; last_name?: string | null; submitted_at?: string | null; created_at?: string | null };
export type PAssignment = { id: string; personnel_id: string; location_id: string; status: string; role_label?: string | null; source_application_id?: string | null;
  applicant_id?: string | null; first_name?: string | null; last_name?: string | null; shirt_size?: string | null; boot_size?: string | null; checkin?: string | null };

export type PostingRow = PPosting & { duplicate: boolean; fresh: number; needsInfo: number; approved: number; pending: number; unassigned: { applicationId: string; name: string }[] };
export type RecruitingBlock = { locationId: string | null; postings: PostingRow[]; open: number; fresh: number; needsInfo: number; approved: number; pending: number };
export type RecruitingTotals = { open: number; fresh: number; approved: number };

const titleKey = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");
const onSite = (a: PAssignment) => a.status === "active" || a.status === "pending";

/**
 * Recruiting: postings grouped by site (in the given site order, "No site yet" last) with New, Needs info, Approved
 * (approved but on no site of this project) and Pending onboarding counts. Anyone on a site roster is left out; they
 * are under Assigned. `total` counts each person once; `totals` feed the one-line summary.
 * "Possible duplicate" = an open posting whose title equals another open posting's title on this project.
 */
export function recruitingView(postings: PPosting[], apps: PApp[], assignments: PAssignment[], siteOrder: string[]): { blocks: RecruitingBlock[]; total: number; totals: RecruitingTotals } {
  const placed = assignments.filter(onSite);
  const rosterApplicants = new Map<string, boolean>(); // applicant -> every placement still pending onboarding
  const rosterApps = new Map<string, boolean>();
  const note = (m: Map<string, boolean>, key: string | null | undefined, pending: boolean) => { if (key) m.set(key, (m.get(key) ?? true) && pending); };
  for (const a of placed) { note(rosterApplicants, a.applicant_id, a.status === "pending"); note(rosterApps, a.source_application_id, a.status === "pending"); }

  const sameTitle = new Map<string, number>();
  for (const p of postings) if (p.is_open) sameTitle.set(titleKey(p.title), (sameTitle.get(titleKey(p.title)) ?? 0) + 1);
  const rows = new Map<string, PostingRow>(postings.map((p) => [p.id, { ...p, duplicate: p.is_open && (sameTitle.get(titleKey(p.title)) ?? 0) > 1, fresh: 0, needsInfo: 0, approved: 0, pending: 0, unassigned: [] }]));

  const live = apps.filter((a) => a.job_posting_id && rows.has(a.job_posting_id));
  const { hidden } = foldUnderApproved(live.map((a) => ({ ...a, job_posting_id: a.job_posting_id })));
  const people = new Set<string>();
  for (const a of live) {
    const row = rows.get(a.job_posting_id!)!, tab = tabOf(a.status);
    if (tab === "not_selected") continue;
    const pendingPlacement = rosterApps.has(a.id) ? rosterApps.get(a.id)! : rosterApplicants.has(a.applicant_id) ? rosterApplicants.get(a.applicant_id)! : null;
    if (pendingPlacement !== null) { if (tab === "approved" && pendingPlacement) row.pending += 1; continue; } // on a roster: listed under Assigned
    if (hidden.has(a.id)) continue; // already approved elsewhere: folded, as in the Applications lists
    if (tab === "new") row.fresh += 1;
    else if (tab === "needs_info") row.needsInfo += 1;
    else { row.approved += 1; row.unassigned.push({ applicationId: a.id, name: [a.first_name, a.last_name].filter(Boolean).join(" ").trim() || "Applicant" }); }
    people.add(a.applicant_id);
  }

  const shown = [...rows.values()].filter((r) => r.is_open || r.fresh + r.needsInfo + r.approved + r.pending > 0).sort((a, b) => Number(b.is_open) - Number(a.is_open) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  for (const r of shown) r.unassigned.sort((a, b) => a.name.localeCompare(b.name));
  const order = [...siteOrder, ...new Set(shown.map((r) => r.location_id).filter((id): id is string => !!id && !siteOrder.includes(id))), null];
  const blocks = order.map((locationId) => {
    const list = shown.filter((r) => r.location_id === locationId);
    const sum = (k: "fresh" | "needsInfo" | "approved" | "pending") => list.reduce((n, r) => n + r[k], 0);
    return { locationId, postings: list, open: list.filter((r) => r.is_open).length, fresh: sum("fresh"), needsInfo: sum("needsInfo"), approved: sum("approved"), pending: sum("pending") };
  }).filter((b) => b.postings.length > 0);
  const all = (k: "open" | "fresh" | "approved") => blocks.reduce((n, b) => n + b[k], 0);
  return { blocks, total: people.size, totals: { open: all("open"), fresh: all("fresh"), approved: all("approved") } };
}

export type AssignedBlock = { locationId: string; active: PAssignment[]; pending: PAssignment[] };
/** Assigned: the current site rosters, per site in the given order: active people, then pending onboarding. `total` counts each person once. */
export function assignedView(assignments: PAssignment[], siteOrder: string[]): { blocks: AssignedBlock[]; total: number } {
  const placed = assignments.filter(onSite);
  const byName = (a: PAssignment, b: PAssignment) => `${a.last_name ?? ""} ${a.first_name ?? ""}`.localeCompare(`${b.last_name ?? ""} ${b.first_name ?? ""}`);
  const order = [...siteOrder, ...new Set(placed.map((a) => a.location_id).filter((id) => !siteOrder.includes(id)))];
  const blocks = order.map((locationId) => {
    const here = placed.filter((a) => a.location_id === locationId);
    return { locationId, active: here.filter((a) => a.status === "active").sort(byName), pending: here.filter((a) => a.status === "pending").sort(byName) };
  }).filter((b) => b.active.length + b.pending.length > 0);
  return { blocks, total: new Set(placed.map((a) => a.personnel_id)).size };
}
