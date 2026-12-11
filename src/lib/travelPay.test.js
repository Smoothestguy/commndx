import { describe, expect, it } from "vitest";
import { travelBillLine, payableMinutes, eligible } from "./travelPay";

describe("travel time on a bill", () => {
  it("is one separate line: payable hours and the approved amount, skipping trips with nothing payable", () => {
    const line = travelBillLine([
      { id: "a", payable_minutes: 30, pay: { rate: 20, amount: 10 } },
      { id: "b", payable_minutes: 45, pay: [{ rate: 20, amount: 15 }] },
      { id: "c", payable_minutes: 0, pay: { rate: 20, amount: 0 } },
    ]);
    expect(line).toEqual({ ids: ["a", "b"], hours: 1.25, rate: 20, amount: 25 });
    expect(travelBillLine([{ id: "c", payable_minutes: 0, pay: null }])).toBeNull();
  });
  it("uses the owner's rules: over 60 minutes to be eligible, minutes over the threshold, daily cap", () => {
    const rule = { scope: "company", enabled: true, threshold_minutes: 60, pay_basis: "over_threshold", rate_source: "own", daily_cap_hours: 1 };
    expect(eligible(rule, 60)).toBe(false);
    expect(eligible(rule, 75)).toBe(true);
    expect(payableMinutes({ approvedMin: 95, rule, alreadyPayableToday: 0 })).toBe(35);
    expect(payableMinutes({ approvedMin: 95, rule, alreadyPayableToday: 40 })).toBe(20);
  });
});
