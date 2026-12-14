import { describe, expect, it } from "bun:test";
import { CATEGORY_TYPES, OTHER_TYPES, applyCategory, categoryConditions, categoryOf, isCategory } from "./notificationCategories";

describe("notification categories (owner Dec 14 2026)", () => {
  it("puts every onboarding notice under Onboarding, including new onboarding_ types", () => {
    for (const t of ["personnel_registration", "onboarding_started", "onboarding_complete", "onboarding_email_sent", "onboarding_delivery_alert", "onboarding_problem", "onboarding_link_resent"]) {
      expect(categoryOf(t)).toBe("onboarding");
    }
    expect(categoryOf("onboarding_something_new")).toBe("onboarding");
    expect(categoryOf("ai_watch", "Onboarding problems")).toBe("onboarding");
  });
  it("puts No-show, Not left yet, late and clock notices under Attendance", () => {
    for (const title of ["No-show", "Not left yet", "Running late", "Time record check"]) expect(categoryOf("ai_watch", title)).toBe("attendance");
    for (const t of ["checkin", "arrival_late", "missed_clock_in", "late_clock_in_attempt", "auto_clock_out", "shift_extension"]) expect(categoryOf(t)).toBe("attendance");
  });
  it("puts digest, application and watchdog notices under Recruiting and approvals under Approvals", () => {
    for (const t of ["recruiting_digest", "application_approved", "application_rejected", "new_application", "watchdog_incident"]) expect(categoryOf(t)).toBe("recruiting");
    for (const t of ["po_approval", "co_approval", "change_order_submitted"]) expect(categoryOf(t)).toBe("approvals");
  });
  it("sends anything unmapped to Other, and no type sits in two categories", () => {
    expect(categoryOf("brand_new_type")).toBe("other");
    expect(categoryOf("ai_watch", "Message not delivered")).toBe("other");
    for (const t of OTHER_TYPES) expect(categoryOf(t)).toBe("other");
    const all = Object.values(CATEGORY_TYPES).flat();
    expect(new Set(all).size).toBe(all.length);
  });
  it("filters on the server: Onboarding asks for its types, the prefix and the watch title", () => {
    const c = categoryConditions("onboarding");
    expect(c.or).toContain("notification_type.in.(personnel_registration,");
    expect(c.or).toContain("notification_type.like.onboarding_*");
    expect(c.or).toContain('and(notification_type.eq.ai_watch,title.in.("Onboarding problems"))');
    expect(categoryConditions("all")).toEqual({});
  });
  it("Other excludes every mapped type instead of listing its own", () => {
    const calls = [];
    const q = { or: (f) => (calls.push(["or", f]), q), not: (...a) => (calls.push(["not", ...a]), q) };
    applyCategory(q, "other");
    const notIn = calls.find((c) => c[0] === "not" && c[2] === "in")[3];
    for (const t of Object.values(CATEGORY_TYPES).flat()) expect(notIn).toContain(t);
    expect(calls.some((c) => c[0] === "not" && c[2] === "like" && c[3] === "onboarding_%")).toBe(true);
    expect(calls.find((c) => c[0] === "or")[1]).toContain('title.not.in.("Onboarding problems","No-show"');
  });
  it("only accepts known categories from the address bar", () => {
    expect(isCategory("onboarding")).toBe(true);
    expect(isCategory("nope")).toBe(false);
    expect(isCategory(null)).toBe(false);
  });
});
