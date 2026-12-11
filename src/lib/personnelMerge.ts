// Reading a recorded merge for staff. The merge itself, its rules and Undo live in the database
// (`personnel_merge`, `personnel_merge_revert`); nothing here decides what moves.
export type MergeSnapshot = {
  primary_before?: Record<string, any>; secondary_before?: Record<string, any>; primary_after?: Record<string, any>;
  owned?: Record<string, string[]>; left_for_review?: Record<string, { id: string; why: string }[]>;
  overlaps?: { stays?: { secondary_in: string; secondary_out: string | null; primary_in: string; primary_out: string | null }[]; hours_only?: { entry_date: string; secondary_hours: number; primary_hours: number }[] };
  ended_duplicates?: { location_assignments?: unknown[]; personnel_project_assignments?: unknown[] }; notes?: string[];
};
export type MergeRow = { id: string; primary_id: string; secondary_id: string; merged_at: string; reason: string | null; snapshot: MergeSnapshot; undone_at: string | null };

const LABEL: Record<string, string> = { visit_personnel: "visits", time_entries: "time records", location_assignments: "site roster entries", personnel_project_assignments: "project roster entries",
  location_attendance: "attendance days", document_signatures: "signatures", personnel_documents: "documents", worker_messages: "messages", messages: "messages", personnel_payments: "payments" };
/** What actually moved: everything the second record owned minus what had to stay, in plain words, largest first. */
export function movedSummary(s: MergeSnapshot): { label: string; count: number }[] {
  const by = new Map<string, number>();
  for (const [key, ids] of Object.entries(s.owned ?? {})) {
    const n = ids.length - (s.left_for_review?.[key]?.length ?? 0);
    if (n <= 0) continue;
    const label = LABEL[key.split(".")[0]] ?? "other records";
    by.set(label, (by.get(label) ?? 0) + n);
  }
  return [...by.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
/** Overlapping time that was NOT moved or added up, for staff to review. */
export function overlapCount(s: MergeSnapshot): number { return (s.overlaps?.stays?.length ?? 0) + (s.overlaps?.hours_only?.length ?? 0); }
export const personName = (c?: Record<string, any> | null) => [c?.first_name, c?.last_name].filter(Boolean).join(" ") || "Person";
