import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { patchRowById, pickLive } from "./selectedRecord";
import { requirementInsertRows } from "./manualRequirementSave";

const A = { id: "a", contacted_at: null, notes: "note for A" };
const B = { id: "b", contacted_at: null, notes: null };
const C = { id: "c", contacted_at: null, notes: null };

describe("one applicant at a time", () => {
  test("marking B contacted changes only B", () => {
    const list = [A, B, C];
    const next = patchRowById(list, "b", { contacted_at: "2026-12-10T00:00:00Z" });
    expect(next[1].contacted_at).toBe("2026-12-10T00:00:00Z");
    expect(next[0]).toBe(A); // untouched rows keep their identity
    expect(next[2]).toBe(C);
    expect(next.filter((r) => r.contacted_at).map((r) => r.id)).toEqual(["b"]);
    expect(list[1].contacted_at).toBeNull(); // input not mutated
  });
  test("an id that is not in the list changes nothing", () => {
    const list = [A, B];
    expect(patchRowById(list, "zzz", { contacted_at: "x" })).toBe(list);
  });
  test("the open record follows the live list, never the clicked snapshot", () => {
    const fresh = { ...B, contacted_at: "now" };
    expect(pickLive([A, fresh], "b", B)).toBe(fresh);
    expect(pickLive([A], "b", B)).toBe(B); // filtered out of the list: keep last copy of the SAME id
    expect(pickLive([A], "b", A)).toBeNull(); // never fall back to a different applicant
    expect(pickLive([A, B], null, A)).toBeNull();
  });
  test("applicant panels start clean for each person (keyed by id)", () => {
    const dialog = readFileSync("src/components/staffing/ApplicationDetailDialog.tsx", "utf8");
    expect(dialog).toContain('<ApplicationDetailDialogBody key={props.application?.id ?? "none"}');
    const drawer = readFileSync("src/components/workforce/WorkforceApplicantDrawer.tsx", "utf8");
    expect(drawer).toContain('<WorkforceApplicantDrawerBody key={props.applicant?.id ?? "none"}');
  });
});

describe("location positions insert", () => {
  test("new rows never carry an id key (undefined id was sent as NULL)", () => {
    const rows = requirementInsertRows(
      [{ id: undefined, role_label: "General Labor", headcount_needed: 50, bill_rate: 20 }, { id: "kept", role_label: "Lead", headcount_needed: 1 }, { role_label: "Forklift Operator", headcount_needed: 3, extra: "x" }],
      "loc-1",
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(Object.keys(r).sort()).toEqual(["bill_rate", "headcount_needed", "location_id", "notes", "role_label"]);
      expect(r.location_id).toBe("loc-1");
    }
    expect(rows[1].bill_rate).toBeNull();
  });
});
