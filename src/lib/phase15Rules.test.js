import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Pure copies of the two display rules are imported from their modules' source text where importing the module
// would pull in the backend client; the rules themselves are asserted, not the markup.
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("notification badge", () => {
  const cap = Number(/UNREAD_BADGE_CAP = (\d+)/.exec(src("../integrations/supabase/hooks/useAdminNotifications.ts"))[1]);
  const unreadBadge = (n) => (n > cap ? `${cap}+` : String(n));
  test("shows the number up to 99 and 99+ above it", () => {
    expect(cap).toBe(99);
    expect(unreadBadge(7)).toBe("7");
    expect(unreadBadge(99)).toBe("99");
    expect(unreadBadge(100)).toBe("99+");
    expect(unreadBadge(6091)).toBe("99+");
  });
  test("the count is capped at the server, never an exact count of every unread row", () => {
    const hook = src("../integrations/supabase/hooks/useAdminNotifications.ts");
    expect(hook.includes('count: "exact"')).toBe(false);
    expect(hook.includes(".limit(UNREAD_BADGE_CAP + 1)")).toBe(true);
  });
});

describe("live updates", () => {
  test("only the three conversation tables (and the user-invite log) are listened to", () => {
    const allowed = new Set(["conversations", "conversation_messages", "conversation_participants", "invitation_activity_log"]);
    for (const file of ["../integrations/supabase/hooks/useAdminNotifications.ts", "../integrations/supabase/hooks/useVendorBillAttachments.ts", "../pages/AuditLogs.tsx", "../hooks/useTypingIndicator.ts"]) {
      expect(src(file).includes("postgres_changes")).toBe(false);
    }
    const conv = src("../integrations/supabase/hooks/useConversations.ts");
    for (const m of conv.matchAll(/table:\s*["']([a-z_]+)["']/g)) expect(allowed.has(m[1])).toBe(true);
  });
});

describe("decisions are for admins and managers", () => {
  const hooks = src("../integrations/supabase/hooks/useStaffingApplications.ts");
  test("approve, reject, reverse and create-worker all check the role before any write", () => {
    for (const name of ["async function approveAndHire(", "export const useRejectApplication", "export const useReverseApprovalWithReason", "export const useCreateWorkerForApproved"]) {
      const at = hooks.indexOf(name);
      expect(at).toBeGreaterThan(-1);
      const body = hooks.slice(at, at + 1400);
      const guard = body.indexOf("await requireDecider()");
      expect(guard).toBeGreaterThan(-1);
      const firstWrite = body.search(/\.(update|insert|delete)\(/);
      if (firstWrite > -1) expect(guard).toBeLessThan(firstWrite);
    }
  });
  test("every Approve button runs the one shared sequence", () => {
    expect((hooks.match(/await approveAndHire\(/g) ?? []).length).toBe(2);
  });
  test("a vendor record is created only for Vendor or Personnel + Vendor", () => {
    const inserts = [...hooks.matchAll(/\.from\("vendors"\)\s*\.insert\(/g)];
    expect(inserts.length).toBe(1);
    const before = hooks.slice(0, inserts[0].index);
    expect(before.lastIndexOf('if (recordType === "vendor" || recordType === "personnel_vendor") {')).toBeGreaterThan(before.lastIndexOf("export const useApproveApplicationWithType"));
    expect(hooks.includes("creating linked vendor for QB sync")).toBe(false);
  });
  test("a person who already has a worker record is never asked 'Existing worker found' again", () => {
    const at = hooks.indexOf("async function resolveHireDecision(");
    const body = hooks.slice(at, at + 1600);
    expect(body.indexOf('.eq("applicant_id", applicant.id)')).toBeGreaterThan(-1);
    expect(body.indexOf('.eq("applicant_id", applicant.id)')).toBeLessThan(body.indexOf("askHireMatch("));
  });
});
