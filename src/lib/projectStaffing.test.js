import { test, expect } from "bun:test";
import { staffingView, staffingLine, applicationsHref } from "./projectStaffing";

const p = (id, title, over = {}) => ({ id, title, is_open: true, request_id: "r" + id, location_id: null, new: 0, needs_info: 0, approved: 0, pending_onboarding: 0, ...over });

test("an open posting with the same title as another open posting on the project is a possible duplicate", () => {
  const v = staffingView([
    p("1", "Water Barrier installation personnel", { location_id: "A", new: 84 }),
    p("2", "water barrier  installation personnel "),
    p("3", "Water Barrier installation personnel", { is_open: false, new: 2 }),
    p("4", "Operators forklift"),
  ], [], ["A"]);
  const rows = v.blocks.flatMap((b) => b.postings);
  expect(rows.find((r) => r.id === "1").duplicate).toBe(true);
  expect(rows.find((r) => r.id === "2").duplicate).toBe(true);
  expect(rows.find((r) => r.id === "3").duplicate).toBe(false); // closed postings are never flagged
  expect(rows.find((r) => r.id === "4").duplicate).toBe(false);
});

test("sites come first in their order, 'No site yet' last, with roster counts per site", () => {
  const v = staffingView([p("1", "B job", { location_id: "B", new: 3, approved: 1 }), p("2", "No site job", { needs_info: 2 }), p("3", "A job", { location_id: "A", pending_onboarding: 4 })],
    [{ location_id: "A", active: 20, pending: 4 }], ["A", "B"]);
  expect(v.blocks.map((b) => b.locationId)).toEqual(["A", "B", null]);
  expect(v.blocks[0]).toMatchObject({ open: 1, pending: 4, rosterActive: 20, rosterPending: 4 });
  expect(v.blocks[2]).toMatchObject({ needsInfo: 2, rosterActive: 0 });
});

test("a closed posting shows only while it still has applications", () => {
  const v = staffingView([p("1", "Closed empty", { is_open: false }), p("2", "Closed with people", { is_open: false, approved: 5 })], [], []);
  expect(v.blocks.flatMap((b) => b.postings).map((r) => r.id)).toEqual(["2"]);
  expect(v.totals).toEqual({ open: 0, fresh: 0, approved: 5 });
});

test("the Locations line reads '7 postings · 115 new · 58 approved'", () => {
  expect(staffingLine({ open: 7, fresh: 115, approved: 58 })).toBe("7 postings · 115 new · 58 approved");
  expect(staffingLine({ open: 1, fresh: 0, approved: 0 })).toBe("1 posting · 0 new · 0 approved");
});

test("links into Applications carry the project, site or posting", () => {
  expect(applicationsHref({ posting: "p1" })).toBe("/staffing/applications?posting=p1");
  expect(applicationsHref({ project: "x", location: "y" })).toBe("/staffing/applications?project=x&location=y");
  expect(applicationsHref({})).toBe("/staffing/applications");
});
