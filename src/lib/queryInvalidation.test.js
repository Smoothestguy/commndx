import { describe, expect, it } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { entitiesOfKey, installEntityInvalidation, invalidateEntity } from "./queryInvalidation";

const stale = (qc, key) => qc.getQueryState(key)?.isInvalidated;
const seed = (qc, keys) => keys.forEach((k) => qc.setQueryData(k, 1));

describe("central refresh map (owner Dec 14 2026)", () => {
  it("knows the differently named lists of one kind of record", () => {
    for (const k of ["personnel", "personnel-with-relations", "personnel-stats-panel", "workforce-pool", "personnel-current-status", "on-site-now"]) expect(entitiesOfKey(k)).toContain("personnel");
    for (const k of ["time-entries", "all-time-entries", "time_entries", "admin-time-entries", "open-clock-entry"]) expect(entitiesOfKey(k)).toContain("timeEntries");
    for (const k of ["purchase_orders", "po_addendums", "vendor-bills-by-po"]) expect(entitiesOfKey(k)).toContain("purchaseOrders");
    for (const k of ["project-locations", "location-assignments", "location-staffing-summary"]) expect(entitiesOfKey(k)).toContain("locations");
    expect(entitiesOfKey("admin-notifications-unread-count")).toEqual(["notifications"]);
    expect(entitiesOfKey("signed-url")).toEqual([]);
    expect(entitiesOfKey("image-optimizations")).toEqual([]);
  });
  it("a save that refreshes one personnel list refreshes the other personnel lists too", () => {
    const qc = new QueryClient(); installEntityInvalidation(qc);
    seed(qc, [["personnel", { status: "active" }], ["personnel-with-relations"], ["workforce-pool"], ["invoices"], ["signed-url", "b", "p"]]);
    qc.invalidateQueries({ queryKey: ["personnel"] });
    expect(stale(qc, ["personnel", { status: "active" }])).toBe(true);
    expect(stale(qc, ["personnel-with-relations"])).toBe(true);
    expect(stale(qc, ["workforce-pool"])).toBe(true);
    expect(stale(qc, ["invoices"])).toBe(false);
    expect(stale(qc, ["signed-url", "b", "p"])).toBe(false);
  });
  it("an assignment save refreshes people, projects and rosters; an unrelated save refreshes only itself", () => {
    const qc = new QueryClient(); installEntityInvalidation(qc);
    seed(qc, [["personnel"], ["projects"], ["project-roster", "x"], ["customers"], ["badge-templates"], ["default-badge-template"]]);
    qc.invalidateQueries({ queryKey: ["personnel-project-assignments"] });
    expect(stale(qc, ["personnel"])).toBe(true);
    expect(stale(qc, ["project-roster", "x"])).toBe(true);
    expect(stale(qc, ["customers"])).toBe(false);
    qc.invalidateQueries({ queryKey: ["badge-templates"] });
    expect(stale(qc, ["badge-templates"])).toBe(true);
    expect(stale(qc, ["default-badge-template"])).toBe(false);
  });
  it("invalidateEntity refreshes a whole kind by name and installing twice changes nothing", () => {
    const qc = new QueryClient(); installEntityInvalidation(qc); installEntityInvalidation(qc);
    seed(qc, [["vendor-bills"], ["vendor-bill", "1"], ["personnel"]]);
    invalidateEntity(qc, "vendorBills");
    expect(stale(qc, ["vendor-bills"])).toBe(true);
    expect(stale(qc, ["vendor-bill", "1"])).toBe(true);
    expect(stale(qc, ["personnel"])).toBe(false);
  });
});
