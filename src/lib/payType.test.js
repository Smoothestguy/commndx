import { describe, expect, test } from "bun:test";
import { FF_PAYROLL, agencyPayBlock, matchesPayType, payTypeLabel, payTypesAmong, splitByPayType } from "./payType";
import { agencyOf, payTypeOf } from "./personKindLabels";

describe("pay type", () => {
  test("pay type is FF payroll or Subcontractor: {name}", () => {
    expect(payTypeLabel(null)).toBe("FF payroll");
    expect(payTypeLabel("DOM SOLUTIONS")).toBe("Subcontractor: DOM SOLUTIONS");
    expect(payTypeOf({ kind: "agency", employer: "DOM SOLUTIONS" })).toBe("Subcontractor: DOM SOLUTIONS");
    expect(payTypeOf({ kind: "contract", employer: null })).toBe(FF_PAYROLL);
    expect(payTypeOf({ kind: "customer", employer: "Patriot" })).toBe(FF_PAYROLL);
    expect(agencyOf({ kind: "contract", employer: "Solo LLC" })).toBe(null);
  });
  test("totals are split FF vs each agency, FF first", () => {
    const rows = [{ p: "Subcontractor: B", h: 8 }, { p: FF_PAYROLL, h: 10 }, { p: "Subcontractor: A", h: 4 }, { p: FF_PAYROLL, h: 2 }, { p: "Subcontractor: B", h: 1.5 }];
    expect(splitByPayType(rows, (r) => r.p, (r) => r.h).map((g) => [g.payType, g.hours])).toEqual([[FF_PAYROLL, 12], ["Subcontractor: A", 4], ["Subcontractor: B", 9.5]]);
    expect(payTypesAmong(rows.map((r) => r.p))).toEqual([FF_PAYROLL, "Subcontractor: A", "Subcontractor: B"]);
  });
  test("the pay type filter", () => {
    expect(matchesPayType("Subcontractor: A", "all")).toBe(true);
    expect(matchesPayType("Subcontractor: A", FF_PAYROLL)).toBe(false);
    expect(matchesPayType(FF_PAYROLL, FF_PAYROLL)).toBe(true);
  });
  test("the block message names the subcontractor", () => {
    expect(agencyPayBlock("Ana Lopez", "DOM SOLUTIONS")).toBe("Ana Lopez works for the subcontractor DOM SOLUTIONS and is paid only through that subcontractor's invoice, not Fairfield payroll.");
  });
});
