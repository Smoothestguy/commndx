import { describe, expect, it } from "bun:test";
import { entryScriptOf, isNewVersion } from "./appVersion";
import { matchRouteChunk } from "./routePreload";

describe("new version bar", () => {
  const html = (h) => `<html><head><script type="module" crossorigin src="/assets/index-${h}.js"></script></head></html>`;
  it("shows only when a different build is live", () => {
    expect(isNewVersion(entryScriptOf(html("aaa")), entryScriptOf(html("bbb")))).toBe(true);
    expect(isNewVersion(entryScriptOf(html("aaa")), entryScriptOf(html("aaa")))).toBe(false);
  });
  it("never shows when either build is unknown (development, or the check failed)", () => {
    expect(isNewVersion(null, "/assets/index-b.js")).toBe(false);
    expect(isNewVersion("/assets/index-a.js", entryScriptOf("<html></html>"))).toBe(false);
  });
});

describe("early loading of screens", () => {
  it("matches staff screens, the most specific first", () => {
    expect(matchRouteChunk("/personnel")?.pattern).toBe("/personnel");
    expect(matchRouteChunk("/personnel/abc-123?edit=true")?.pattern).toBe("/personnel/:id");
    expect(matchRouteChunk("/projects/p1/locations/l1")?.pattern).toBe("/projects/:projectId/locations/:locationId");
    expect(matchRouteChunk("/invoices/new")?.pattern).toBe("/invoices/new");
  });
  it("never touches worker, customer or agency link pages", () => {
    for (const p of ["/punch/tok", "/apply/tok", "/onboard/tok", "/sign/tok", "/confirm/tok", "/arrive/tok", "/kiosk/tok", "/portal", "/vendor/agency"]) expect(matchRouteChunk(p)).toBeNull();
  });
});
