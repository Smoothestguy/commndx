import { describe, it, expect } from "bun:test";
import { sections, isItemVisible, isSectionVisible, isNavItemActive } from "../components/layout/navConfig";

const visibleFor = (admin, manager, accounting = false) =>
  sections
    .filter((s) => isSectionVisible(s, admin, manager, accounting))
    .flatMap((s) => s.items.filter((i) => isItemVisible(i, admin, manager, accounting)).map((i) => i.href));

describe("sidebar navigation", () => {
  it("has exactly one entry per destination", () => {
    const all = sections.flatMap((s) => s.items.map((i) => i.href));
    expect(new Set(all).size).toBe(all.length);
  });
  it("field role sees only field tools, no money or workforce admin", () => {
    expect(visibleFor(false, false).sort()).toEqual(["/", "/locations", "/messages", "/projects", "/reimbursements", "/time-tracking"].sort());
  });
  it("accounting sees financials but not workforce", () => {
    const v = visibleFor(false, false, true);
    expect(v).toContain("/invoices");
    expect(v).not.toContain("/personnel");
  });
  it("Bench and Personnel never highlight together", () => {
    expect(isNavItemActive("/personnel?segment=bench", "/personnel", "?segment=bench")).toBe(true);
    expect(isNavItemActive("/personnel", "/personnel", "?segment=bench")).toBe(false);
    expect(isNavItemActive("/personnel", "/personnel/abc", "")).toBe(true);
  });
  it("Onboarding Review sits right below Personnel, for admins and managers only, and highlights alone", () => {
    const workforce = sections.find((s) => s.title === "Workforce").items;
    const i = workforce.findIndex((x) => x.href === "/personnel");
    expect(workforce[i + 1].name).toBe("Onboarding Review");
    expect(workforce[i + 1].href).toBe("/personnel/onboarding-review");
    expect(workforce[i + 1].badge).toBe("onboarding-review");
    expect(visibleFor(true, false)).toContain("/personnel/onboarding-review");
    expect(visibleFor(false, true)).toContain("/personnel/onboarding-review");
    expect(visibleFor(false, false)).not.toContain("/personnel/onboarding-review");
    expect(visibleFor(false, false, true)).not.toContain("/personnel/onboarding-review");
    expect(isNavItemActive("/personnel/onboarding-review", "/personnel/onboarding-review", "")).toBe(true);
    expect(isNavItemActive("/personnel", "/personnel/onboarding-review", "")).toBe(false);
  });
  it("keeps locations immediately after projects and the map in Workforce", () => {
    const operations = sections.find(s => s.title === 'Operations').items.map(i => i.href);
    expect(operations[operations.indexOf('/projects') + 1]).toBe('/locations');
    expect(sections.find(s => s.title === 'Workforce').items.map(i => i.href)).toContain('/staffing/map');
    expect(operations).not.toContain('/staffing/map');
  });
});
