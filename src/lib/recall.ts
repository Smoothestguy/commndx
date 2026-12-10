/** Recall list helpers. Ranking is computed in the database (recall_candidates); the screen only picks defaults. */
export type RecallCandidate = {
  position_id: string;
  position_label: string;
  personnel_id: string;
  applicant_id: string | null;
  full_name: string;
  on_bench: boolean;
  rating: number | null;
  miles: number | null;
  availability_status: string;
  availability_updated_at: string | null;
  available_from: string | null;
  last_project_name: string | null;
  last_worked_on: string | null;
  match_reason: string;
  can_text: boolean;
  cant_text_reason: string | null;
  already_applied: boolean;
  invited_at: string | null;
  rank: number;
};

export const RECALL_REINVITE_DAYS = 7;
export const DEFAULT_RECALL_TEXT =
  "Fairfield Response Group: Hi {first_name}, we have work on {{project_name}} and want you back. Apply in 2 minutes: {link} Reply STOP to opt out.";

export const openHeadcount = (headcount: number | null | undefined, hired: number) => Math.max(0, (headcount ?? 0) - hired);

/** Someone we can text now who has not applied and was not texted about this job in the last 7 days. */
export function isRecallSelectable(c: RecallCandidate, now: number = Date.now()): boolean {
  if (!c.can_text || c.already_applied) return false;
  return !(c.invited_at && now - Date.parse(c.invited_at) < RECALL_REINVITE_DAYS * 86400000);
}

/** Default picks for one position: the top N selectable people, N = open headcount. */
export function defaultRecallSelection(rows: RecallCandidate[], open: number, now: number = Date.now()): string[] {
  return [...rows].sort((a, b) => a.rank - b.rank).filter((c) => isRecallSelectable(c, now)).slice(0, Math.max(0, open)).map((c) => c.personnel_id);
}
