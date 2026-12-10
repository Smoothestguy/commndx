import { expect, test } from "bun:test";
import { positionsFromLocation } from "./pullPositions";

test("pulling positions copies role and headcount, never a rate", () => {
  const out = positionsFromLocation(
    [{ role_label: "General Labor", headcount_needed: 50, bill_rate: 20 }, { role_label: "Forklift Operator", headcount_needed: 3, bill_rate: 20 }],
    [{ id: "b1", name: "General Labor" }],
    [],
  );
  expect(out.map((p) => [p.position_label, p.headcount, p.advertised_pay_rate])).toEqual([["General Labor", 50, null], ["Forklift Operator", 3, null]]);
  expect(out[0].rate_bracket_id).toBe("b1");
  expect(out[1]._isNewBracket).toBe(true);
  expect(JSON.stringify(out)).not.toContain("bill_rate");
});

test("roles already on the posting and zero headcounts are skipped", () => {
  const out = positionsFromLocation(
    [{ role_label: "general labor ", headcount_needed: 5 }, { role_label: "Supervisor", headcount_needed: 0 }, { role_label: "Techs", headcount_needed: 2 }],
    [],
    ["General Labor"],
  );
  expect(out.map((p) => p.position_label)).toEqual(["Techs"]);
});
