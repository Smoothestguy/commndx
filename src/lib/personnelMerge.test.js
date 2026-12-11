import { describe, expect, test } from "bun:test";
import { movedSummary, overlapCount } from "./personnelMerge";

describe("merge history", () => {
  test("reports what moved without the records that had to stay, and never adds overlapping time", () => {
    const snap = {
      owned: { "time_entries.personnel_id": ["a", "b"], "visit_personnel.personnel_id": ["v"], "location_assignments.personnel_id": ["x", "y"], "worker_messages.personnel_id": ["m"], "messages.recipient_id": ["n"] },
      left_for_review: { "location_assignments.personnel_id": [{ id: "x", why: "duplicate" }] },
      overlaps: { stays: [{ secondary_in: "1", secondary_out: "2", primary_in: "1", primary_out: "2" }], hours_only: [{ entry_date: "2026-11-16", secondary_hours: 6, primary_hours: 8 }] },
    };
    expect(movedSummary(snap)).toEqual([{ label: "messages", count: 2 }, { label: "time records", count: 2 }, { label: "site roster entries", count: 1 }, { label: "visits", count: 1 }]);
    expect(overlapCount(snap)).toBe(2);
    expect(movedSummary({})).toEqual([]);
  });
});
