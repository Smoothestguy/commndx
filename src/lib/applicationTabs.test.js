import { describe, expect, test } from "bun:test";
import { alsoAppliedLabel, foldUnderApproved, onboardingStage, tabCounts, tabOf } from "./applicationTabs";
import { moveStatusInList } from "./applicationStatusCache";

const app = (id, status, applicant_id, job_posting_id = "jp1", submitted_at = "2026-12-11T00:53:48Z") => ({ id, status, applicant_id, job_posting_id, submitted_at });

describe("status tabs", () => {
  test("each status has exactly one tab; approved is never New", () => {
    expect(["submitted", "reviewing", "updated"].map(tabOf)).toEqual(["new", "new", "new"]);
    expect(tabOf("needs_info")).toBe("needs_info");
    expect(tabOf("approved")).toBe("approved");
    expect(["rejected", "closed"].map(tabOf)).toEqual(["not_selected", "not_selected"]);
  });
  test("approving, rejecting and asking for info move the person and the counts", () => {
    let list = [app("a", "submitted", "p1"), app("b", "submitted", "p2"), app("c", "submitted", "p3")];
    expect(tabCounts(list)).toEqual({ new: 3, needs_info: 0, approved: 0, not_selected: 0 });
    list = moveStatusInList(list, undefined, "a", "approved");
    list = moveStatusInList(list, undefined, "b", "rejected");
    list = moveStatusInList(list, undefined, "c", "needs_info");
    expect(tabCounts(list)).toEqual({ new: 0, needs_info: 1, approved: 1, not_selected: 1 });
  });
  test("an approved person's other undecided application sits under the approved one, not in New", () => {
    const approved = app("x", "approved", "manyder");
    const second = app("y", "submitted", "manyder", "jp1", "2026-12-11T00:53:57Z");
    const other = app("z", "submitted", "someone");
    const { hidden, alsoApplied } = foldUnderApproved([approved, second, other]);
    expect([...hidden]).toEqual(["y"]);
    expect(alsoApplied.get("x")).toEqual([second]);
    expect(alsoAppliedLabel(approved, second)).toBe("also applied 9s later");
    // reversing the approval brings the application back
    expect(foldUnderApproved([{ ...approved, status: "submitted" }, second]).hidden.size).toBe(0);
  });
  test("folds under the approval on the same posting when there are several; rejected ones stay in Not selected", () => {
    const a1 = app("a1", "approved", "p", "jp1", "2026-12-01T00:00:00Z");
    const a2 = app("a2", "approved", "p", "jp2", "2026-12-05T00:00:00Z");
    const n = app("n", "needs_info", "p", "jp1", "2026-11-28T00:00:00Z");
    const r = app("r", "rejected", "p", "jp2");
    const { hidden, alsoApplied } = foldUnderApproved([a1, a2, n, r]);
    expect([...hidden]).toEqual(["n"]);
    expect(alsoApplied.get("a1")).toEqual([n]);
    expect(alsoAppliedLabel(a1, n)).toBe("also applied 3 days earlier");
  });
});

describe("onboarding chip", () => {
  test("sent, then in progress, then complete", () => {
    expect(onboardingStage({ onboarding_status: "pending" }, [])).toBe("not_sent");
    expect(onboardingStage({ onboarding_status: "pending" }, [{}])).toBe("sent");
    expect(onboardingStage({ onboarding_status: "pending" }, [{ first_opened_at: "2026-12-10T00:00:00Z" }])).toBe("in_progress");
    expect(onboardingStage({ onboarding_status: "completed" }, [{}])).toBe("complete");
    expect(onboardingStage({ onboarding_status: "pending", onboarding_completed_at: "2026-12-10T00:00:00Z" }, [])).toBe("complete");
    expect(onboardingStage({ onboarding_status: "revoked" }, [{ revoked_at: "2026-12-10T00:00:00Z" }])).toBe("revoked");
  });
});
