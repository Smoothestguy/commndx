import { describe, expect, test } from "bun:test";
import { scheduleFit, scheduleSummary } from "./scheduleFit";

describe("Workforce schedule chips", () => {
  test("only real answers match", () => {
    expect(scheduleFit({ shift_pref: "Night" }, "night_ok")).toBe(true);
    expect(scheduleFit({ shift_pref: "Either" }, "night_ok")).toBe(true);
    expect(scheduleFit({ shift_pref: "Day" }, "night_ok")).toBe(false);
    expect(scheduleFit({}, "night_ok")).toBe(false);
    expect(scheduleFit({ days_per_week: "5" }, "five_plus_days")).toBe(true);
    expect(scheduleFit({ days_per_week: "4" }, "five_plus_days")).toBe(false);
    expect(scheduleFit({ long_shifts_ok: "Yes" }, "long_shifts_ok")).toBe(true);
    expect(scheduleFit({ long_shifts_ok: "No" }, "long_shifts_ok")).toBe(false);
    expect(scheduleFit(null, "long_shifts_ok")).toBe(false);
  });
  test("summary line", () => {
    expect(scheduleSummary({ shift_pref: "Night", days_per_week: "6", long_shifts_ok: "Yes" })).toBe("Night shift only · 6 days/wk · 12-hr shifts OK");
    expect(scheduleSummary({})).toBe("");
  });
});
