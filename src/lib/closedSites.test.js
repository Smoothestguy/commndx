import { describe, expect, test } from "bun:test";
import { endable, groupClosedSites } from "./closedSites";

const row = (id, loc, onSite = false) => ({ assignment_id: id, personnel_id: `p${id}`, name: `Person ${id}`, role_label: null, location_id: loc, location_name: `Site ${loc}`, project_name: "P", site_status: "closed", assigned_at: "2026-01-01", end_date: "2026-02-01", end_source: "closeout date", on_site_now: onSite });

describe("closed-site review", () => {
  test("groups people by site, keeping order", () => {
    const g = groupClosedSites([row("1", "a"), row("2", "b"), row("3", "a")]);
    expect(g.map((x) => [x.location_id, x.rows.length])).toEqual([["a", 2], ["b", 1]]);
  });
  test("someone clocked in is never ended", () => {
    const rows = [row("1", "a"), row("2", "a", true), row("3", "a")];
    expect(endable(rows, new Set(["1", "2"]))).toEqual(["1"]);
  });
});
