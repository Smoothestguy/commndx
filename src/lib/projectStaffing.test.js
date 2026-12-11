import { test, expect } from "bun:test";
import { staffingLine, applicationsHref } from "./projectStaffing";

test("the Locations line reads '7 postings · 115 new · 58 approved'", () => {
  expect(staffingLine({ open: 7, fresh: 115, approved: 58 })).toBe("7 postings · 115 new · 58 approved");
  expect(staffingLine({ open: 1, fresh: 0, approved: 0 })).toBe("1 posting · 0 new · 0 approved");
});

test("links into Applications carry the project, site or posting", () => {
  expect(applicationsHref({ posting: "p1" })).toBe("/staffing/applications?posting=p1");
  expect(applicationsHref({ project: "x", location: "y" })).toBe("/staffing/applications?project=x&location=y");
  expect(applicationsHref({})).toBe("/staffing/applications");
});
