import { describe, expect, test, mock } from "bun:test";
mock.module("@/integrations/supabase/client", () => ({ supabase: {} }));
mock.module("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, loading: false }) }));
const { layoutRole, roleStateFrom, roleRetryDelayMs } = await import("./useUserRole");

const ok = (data) => ({ value: { data, error: null }, timedOut: false, error: null });
const down = { value: null, timedOut: true, error: new Error("timeout") };
const refused = { value: { data: null, error: { message: "fetch failed" } }, timedOut: false, error: null };

describe("role lookup when the backend does not answer", () => {
  test("a failed lookup is an error, never 'no role'", () => {
    for (const bad of [down, refused]) {
      const s = roleStateFrom("u1", [bad, ok(null), ok(null)]);
      expect(s.hasError).toBe(true);
      expect(s.role).toBeNull();
    }
    expect(roleStateFrom("u1", [ok({ role: "admin" }), ok(null), ok(null)])).toMatchObject({ hasError: false, role: "admin" });
    expect(roleStateFrom("u1", [ok(null), ok(null), ok({ id: "p" })])).toMatchObject({ hasError: false, role: null, isPersonnel: true });
  });
  test("layout uses the remembered role while failing or loading, and stays unknown with none", () => {
    expect(layoutRole({ loading: false, hasError: true, role: null }, "admin")).toEqual({ role: "admin", known: true });
    expect(layoutRole({ loading: true, hasError: false, role: null }, "manager")).toEqual({ role: "manager", known: true });
    expect(layoutRole({ loading: false, hasError: true, role: null }, null)).toEqual({ role: null, known: false });
  });
  test("worker layout only after a successful lookup with no admin or manager role", () => {
    expect(layoutRole({ loading: false, hasError: false, role: null }, "admin")).toEqual({ role: null, known: true });
    expect(layoutRole({ loading: false, hasError: false, role: "user" }, "admin")).toEqual({ role: "user", known: true });
  });
  test("retries back off and cap at 30 seconds", () => {
    expect([0, 1, 2, 3, 4, 10].map(roleRetryDelayMs)).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
  });
});
