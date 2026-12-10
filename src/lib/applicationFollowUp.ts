// Applications that fell between steps: approved with no worker record, or waiting on the applicant for over a week.
export type FollowUpKind = "not_hired" | "needs_info_stale";

export const FOLLOW_UP_FILTERS: { key: FollowUpKind; label: string }[] = [
  { key: "not_hired", label: "Approved, not hired" },
  { key: "needs_info_stale", label: "Needs info > 7 days" },
];

interface FollowUpApp { status: string; applicant_id: string; updated_at?: string | null }

export const daysSince = (iso: string | null | undefined, now = Date.now()) =>
  iso ? Math.floor((now - new Date(iso).getTime()) / 86_400_000) : 0;

/** `hiredApplicantIds` = applicants that already have a worker record; while it is still loading (undefined) nothing is flagged as not hired. */
export function followUpOf(app: FollowUpApp, hiredApplicantIds: ReadonlySet<string> | undefined, now = Date.now()): FollowUpKind | null {
  if (app.status === "approved" && hiredApplicantIds && !hiredApplicantIds.has(app.applicant_id)) return "not_hired";
  if (app.status === "needs_info" && daysSince(app.updated_at, now) > 7) return "needs_info_stale";
  return null;
}
