import { describe, expect, test } from "bun:test";
import { accountActions, canOpen, logoProblem } from "./agencyAccounts";

describe("agency accounts", () => {
  test("recruiters open the team only; coordinators add hours and invoices; settings and accounts are for the agency admin", () => {
    expect(["task_orders", "team", "hours", "invoices", "settings", "accounts"].filter((a) => canOpen("agency_recruiter", a))).toEqual(["task_orders", "team"]);
    expect(canOpen("agency_coordinator", "hours")).toBe(true);
    expect(canOpen("agency_coordinator", "settings")).toBe(false);
    expect(canOpen("agency_admin", "accounts")).toBe(true);
  });
  test("an agency admin suspends, reactivates or cancels its own sub-accounts, never an agency admin", () => {
    expect(accountActions({ role: "agency_recruiter", status: "active" }, "agency_admin")).toEqual(["suspend", "cancel"]);
    expect(accountActions({ role: "agency_coordinator", status: "suspended" }, "agency_admin")).toEqual(["reactivate", "cancel"]);
    expect(accountActions({ role: "agency_admin", status: "active" }, "agency_admin")).toEqual([]);
    expect(accountActions({ role: "agency_admin", status: "active" }, "ff_admin")).toEqual(["suspend", "cancel"]);
    expect(accountActions({ role: "agency_recruiter", status: "revoked" }, "ff_admin")).toEqual([]);
  });
  test("logo: PNG, JPEG or WebP up to 2 MB", () => {
    expect(logoProblem({ type: "image/png", size: 500_000 })).toBeNull();
    expect(logoProblem({ type: "image/svg+xml", size: 10 })).toContain("PNG");
    expect(logoProblem({ type: "image/jpeg", size: 2 * 1024 * 1024 + 1 })).toContain("2 MB");
  });
});
