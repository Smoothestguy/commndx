import { describe, expect, it } from "bun:test";
import {
  afterRemoval, completionUpdates, formFor, inReviewQueue, markOnboardingNotificationsRead, neighbourId, reviewFlags, reviewQueue, skipTo,
  todayLocal, verificationLabel, REVIEW_COLUMNS,
} from "./onboardingReview";
import { SENSITIVE_PERSONNEL_COLUMNS, PERSONNEL_SAFE_COLUMNS } from "./personnelColumns";
import { categoryOf } from "./notificationCategories";

const person = (over = {}) => ({
  id: "a", status: "active", onboarding_status: "completed", onboarding_completed_at: "2026-12-01T10:00:00Z", i9_completed_at: null,
  deleted_at: null, merged_into_id: null, work_authorization_type: null, work_auth_expiry: null, everify_status: "pending", everify_case_number: null, ...over,
});

describe("Onboarding Review queue rule", () => {
  it("is onboarding completed, no I-9 date, not deleted, not merged", () => {
    expect(inReviewQueue(person())).toBe(true);
    expect(inReviewQueue(person({ onboarding_status: "pending" }))).toBe(false);
    expect(inReviewQueue(person({ i9_completed_at: "2026-12-14T12:00:00Z" }))).toBe(false);
    expect(inReviewQueue(person({ deleted_at: "2026-12-10T00:00:00Z" }))).toBe(false);
    expect(inReviewQueue(person({ merged_into_id: "x" }))).toBe(false);
  });
  const rows = [
    person({ id: "new", onboarding_completed_at: "2026-12-12T10:00:00Z" }),
    person({ id: "old", onboarding_completed_at: "2026-02-27T10:00:00Z" }),
    person({ id: "inactive", status: "inactive", onboarding_completed_at: "2026-07-01T10:00:00Z" }),
    person({ id: "dnh", status: "do_not_hire", onboarding_completed_at: "2026-07-07T10:00:00Z" }),
    person({ id: "done", i9_completed_at: "2026-12-01T12:00:00Z" }),
    person({ id: "nodate", onboarding_completed_at: null }),
  ];
  it("shows active workers by default, oldest completion first", () => {
    expect(reviewQueue(rows).map((r) => r.id)).toEqual(["old", "new", "nodate"]);
  });
  it("the toggle adds inactive and do-not-hire workers, still oldest first", () => {
    expect(reviewQueue(rows, { includeInactive: true }).map((r) => r.id)).toEqual(["old", "inactive", "dnh", "new", "nodate"]);
  });
  it("the list never reads SSN, ITIN or bank numbers and only asks for readable columns", () => {
    const cols = REVIEW_COLUMNS.split(",");
    for (const banned of SENSITIVE_PERSONNEL_COLUMNS) expect(cols).not.toContain(banned);
    const safe = PERSONNEL_SAFE_COLUMNS.split(",");
    for (const c of cols) expect(safe).toContain(c);
  });
});

describe("Onboarding Review flags", () => {
  const full = { id_document_url: null, w9_signed_at: "2026-12-01", bank_account_last4: "1234", direct_deposit_signed_at: "2026-12-01" };
  const verified = (t) => ({ document_type: t, ai_verified: true });
  it("nothing flagged when ID, SSN card, W-9 and direct deposit are there and every document is verified", () => {
    expect(reviewFlags(full, [verified("government_id"), verified("ssn_card")], [{ status: "completed" }])).toEqual([]);
  });
  it("flags each missing item", () => {
    expect(reviewFlags({ id_document_url: null, w9_signed_at: null, bank_account_last4: null, direct_deposit_signed_at: null }, [], []))
      .toEqual(["missing_id", "missing_ssn_card", "missing_w9", "missing_direct_deposit"]);
  });
  it("a green card or work permit counts as ID; a rejected W-9 counts as missing; an unchecked document is flagged", () => {
    expect(reviewFlags(full, [verified("green_card_front"), verified("ssn_card")], [{ status: "verified" }])).toEqual([]);
    expect(reviewFlags(full, [verified("work_permit"), verified("ssn_card")], [{ status: "rejected" }])).toEqual(["missing_w9"]);
    expect(reviewFlags(full, [{ document_type: "government_id", ai_verified: null }, verified("ssn_card")], [{ status: "completed" }])).toEqual(["unverified_document"]);
  });
  it("words the automatic check plainly", () => {
    expect(verificationLabel({ ai_verified: null, ai_verification_confidence: null })).toBe("Not checked");
    expect(verificationLabel({ ai_verified: true, ai_verification_confidence: "high" })).toBe("Verified (high)");
    expect(verificationLabel({ ai_verified: false, ai_verification_confidence: null })).toBe("Not verified");
  });
});

describe("Complete I-9 & Next", () => {
  const now = new Date(2026, 11, 14, 9, 0, 0);
  it("the date defaults to today", () => {
    expect(todayLocal(now)).toBe("2026-12-14");
    expect(formFor(person(), now).i9_date).toBe("2026-12-14");
  });
  it("saves only the I-9 date when nothing else was edited", () => {
    expect(completionUpdates(formFor(person(), now), person())).toEqual({ i9_completed_at: "2026-12-14T12:00:00.000Z" });
    expect(completionUpdates(formFor(person({ everify_status: null }), now), person({ everify_status: null }))).toEqual({ i9_completed_at: "2026-12-14T12:00:00.000Z" });
  });
  it("adds the I-9 / E-Verify fields the reviewer changed, and nothing else", () => {
    const form = { ...formFor(person(), now), i9_date: "2026-12-10", work_authorization_type: "ead", work_auth_expiry: "2027-06-30", everify_status: "verified", everify_case_number: " 2026ABC " };
    expect(completionUpdates(form, person())).toEqual({
      i9_completed_at: "2026-12-10T12:00:00.000Z", work_authorization_type: "ead", work_auth_expiry: "2027-06-30", everify_status: "verified", everify_case_number: "2026ABC",
    });
  });
  it("clearing a field saves it as empty; no date means no save", () => {
    const p = person({ everify_case_number: "X1" });
    expect(completionUpdates({ ...formFor(p, now), everify_case_number: "" }, p)).toEqual({ i9_completed_at: "2026-12-14T12:00:00.000Z", everify_case_number: null });
    expect(completionUpdates({ ...formFor(p, now), i9_date: "" }, p)).toBe(null);
  });
  it("the completed worker leaves the list and the next one opens (the previous one at the end, none when empty)", () => {
    const ids = ["a", "b", "c"];
    expect(afterRemoval(ids, "a")).toBe("b");
    expect(afterRemoval(ids, "c")).toBe("b");
    expect(afterRemoval(["a"], "a")).toBe(null);
    const rows = ids.map((id, i) => person({ id, onboarding_completed_at: `2026-12-0${i + 1}T00:00:00Z` }));
    expect(reviewQueue(rows, { hidden: new Set(["a"]) }).map((r) => r.id)).toEqual(["b", "c"]);
    // Rollback: un-hiding puts the worker back in the same place.
    expect(reviewQueue(rows, { hidden: new Set() }).map((r) => r.id)).toEqual(ids);
  });
});

describe("Skip and keyboard moves", () => {
  const ids = ["a", "b", "c"];
  it("Skip opens the next worker and wraps to the first after the last; the list is untouched", () => {
    expect(skipTo(ids, "a")).toBe("b");
    expect(skipTo(ids, "c")).toBe("a");
    expect(skipTo(["a"], "a")).toBe("a");
    expect(ids).toEqual(["a", "b", "c"]);
  });
  it("J / down moves down, K / up moves up, stopping at the ends; with nothing open it starts at the top or bottom", () => {
    expect(neighbourId(ids, "a", 1)).toBe("b");
    expect(neighbourId(ids, "c", 1)).toBe("c");
    expect(neighbourId(ids, "b", -1)).toBe("a");
    expect(neighbourId(ids, "a", -1)).toBe("a");
    expect(neighbourId(ids, null, 1)).toBe("a");
    expect(neighbourId(ids, null, -1)).toBe("c");
    expect(neighbourId([], null, 1)).toBe(null);
  });
});

describe("marking the worker's onboarding notifications read", () => {
  const fake = (rows = [{ id: "n1" }, { id: "n2" }], error = null) => {
    const calls = [];
    const q = {
      eq: (c, v) => { calls.push(["eq", c, v]); return q; },
      not: (c, o, v) => { calls.push(["not", c, o, v]); return q; },
      or: (f) => { calls.push(["or", f]); return q; },
      select: (c) => { calls.push(["select", c]); return Promise.resolve({ data: rows, error }); },
    };
    return { calls, client: { from: (t) => { calls.push(["from", t]); return { update: (v) => { calls.push(["update", v]); return q; } }; } } };
  };
  it("touches only this reviewer's unread notifications about this worker, onboarding kinds only", async () => {
    const { calls, client } = fake();
    expect(await markOnboardingNotificationsRead(client, "me", "worker-1")).toBe(2);
    expect(calls).toContainEqual(["from", "admin_notifications"]);
    expect(calls).toContainEqual(["update", { is_read: true }]);
    expect(calls).toContainEqual(["eq", "user_id", "me"]);
    expect(calls).toContainEqual(["eq", "related_id", "worker-1"]);
    expect(calls).toContainEqual(["eq", "is_read", false]);
    const or = calls.find((c) => c[0] === "or")[1];
    expect(or).toContain("onboarding_complete");
    expect(or).toContain("notification_type.like.onboarding_*");
    for (const other of ["auto_clock_out", "possible_duplicate", "personnel_synced_to_qb"]) {
      expect(or).not.toContain(other);
      expect(categoryOf(other)).not.toBe("onboarding");
    }
  });
  it("does nothing without a signed-in reviewer or a worker, and reports a failed save", async () => {
    const { calls, client } = fake();
    expect(await markOnboardingNotificationsRead(client, "", "worker-1")).toBe(0);
    expect(await markOnboardingNotificationsRead(client, "me", "")).toBe(0);
    expect(calls).toEqual([]);
    await expect(markOnboardingNotificationsRead(fake([], new Error("denied")).client, "me", "w")).rejects.toThrow("denied");
  });
});
