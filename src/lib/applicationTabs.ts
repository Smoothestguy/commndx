// Status tabs of the Applications lists: one place decides which tab a person is in, so lists and counts always agree.
export type AppTab = "new" | "needs_info" | "approved" | "not_selected";

export const APP_TABS: { value: AppTab; label: string }[] = [
  { value: "new", label: "New" },
  { value: "needs_info", label: "Needs info" },
  { value: "approved", label: "Approved" },
  { value: "not_selected", label: "Not selected" },
];

/** New = waiting on staff (submitted, reviewing, or updated by the applicant). Anything closed or rejected is Not selected. */
export function tabOf(status: string | null | undefined): AppTab {
  if (status === "approved") return "approved";
  if (status === "needs_info") return "needs_info";
  if (status === "submitted" || status === "reviewing" || status === "updated") return "new";
  return "not_selected";
}

export const awaitsDecision = (status: string | null | undefined) => { const t = tabOf(status); return t === "new" || t === "needs_info"; };

interface TabApp { id: string; status: string; applicant_id: string; job_posting_id?: string | null; submitted_at?: string | null; created_at?: string | null }
const when = (a: TabApp) => new Date(a.submitted_at || a.created_at || 0).getTime();

/**
 * A person who is already approved must not also wait in New or Needs info.
 * Their undecided applications are folded under the approved one (same posting first, else the latest approval);
 * nothing is written, so reversing the approval brings them back.
 */
export function foldUnderApproved<T extends TabApp>(apps: readonly T[]): { hidden: Set<string>; alsoApplied: Map<string, T[]> } {
  const approved = new Map<string, T[]>();
  for (const a of apps) if (a.status === "approved") approved.set(a.applicant_id, [...(approved.get(a.applicant_id) ?? []), a]);
  const hidden = new Set<string>();
  const alsoApplied = new Map<string, T[]>();
  for (const a of apps) {
    if (!awaitsDecision(a.status)) continue;
    const anchors = approved.get(a.applicant_id);
    if (!anchors) continue;
    const anchor = anchors.find((x) => x.job_posting_id === a.job_posting_id) ?? anchors.reduce((best, x) => (when(x) > when(best) ? x : best));
    hidden.add(a.id);
    alsoApplied.set(anchor.id, [...(alsoApplied.get(anchor.id) ?? []), a]);
  }
  return { hidden, alsoApplied };
}

export function tabCounts(apps: readonly { status: string }[]): Record<AppTab, number> {
  const counts: Record<AppTab, number> = { new: 0, needs_info: 0, approved: 0, not_selected: 0 };
  for (const a of apps) counts[tabOf(a.status)] += 1;
  return counts;
}

/** "also applied 9s later" / "also applied 3 days earlier", relative to the approved application. */
export function alsoAppliedLabel(anchor: TabApp, other: TabApp): string {
  const diff = when(other) - when(anchor);
  const s = Math.abs(diff) / 1000;
  const gap = s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.round(s / 60)} min` : s < 172_800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86_400)} days`;
  return `also applied ${gap} ${diff >= 0 ? "later" : "earlier"}`;
}

// ---- Onboarding progress of an approved person ----
export type OnboardingStage = "not_sent" | "sent" | "in_progress" | "complete" | "revoked";
export const ONBOARDING_LABEL: Record<OnboardingStage, string> = {
  not_sent: "Onboarding not sent", sent: "Onboarding sent", in_progress: "Onboarding in progress", complete: "Onboarding complete", revoked: "Onboarding link revoked",
};
export interface OnboardingLink { first_opened_at?: string | null; used_at?: string | null; revoked_at?: string | null }

export function onboardingStage(worker: { onboarding_status?: string | null; onboarding_completed_at?: string | null }, links: readonly OnboardingLink[]): OnboardingStage {
  if (worker.onboarding_completed_at || worker.onboarding_status === "completed") return "complete";
  if (worker.onboarding_status === "revoked") return "revoked";
  if (worker.onboarding_status === "in_progress" || links.some((l) => l.first_opened_at || l.used_at)) return "in_progress";
  if (links.some((l) => !l.revoked_at)) return "sent";
  return "not_sent";
}
