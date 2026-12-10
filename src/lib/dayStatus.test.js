import { describe, expect, test } from "bun:test";
import { DAY_GROUPS, dayStatusOf, daySummary, declinedOnDay, howSetText, onSiteSource } from "./dayStatus";

describe("daily confirmation status", () => {
  test("on site wins, then the staff mark, then what the worker said", () => {
    expect(dayStatusOf({ hasStay: true, resolution: "no_show", link: "declined" })).toBe("on_site");
    expect(dayStatusOf({ hasStay: false, presenceSigned: true })).toBe("on_site");
    expect(dayStatusOf({ hasStay: false, resolution: "day_off", link: "confirmed" })).toBe("day_off");
    expect(dayStatusOf({ hasStay: false, resolution: "no_show" })).toBe("no_show");
    expect(dayStatusOf({ hasStay: false, link: "declined" })).toBe("cant_make_it");
    expect(dayStatusOf({ hasStay: false, link: "confirmed" })).toBe("confirmed");
    expect(dayStatusOf({ hasStay: false, link: "opened" })).toBe("not_confirmed");
    expect(dayStatusOf({ hasStay: false })).toBe("not_confirmed");
  });
  test("list order: Not confirmed first, No-show last", () => {
    expect(DAY_GROUPS.map((g) => g.label)).toEqual(["Not confirmed", "Can't make it", "Confirmed", "On site", "Day off / Other site", "No-show"]);
  });
  test("auto when the worker clocked in, signed the site sheet or checked in by geofence; manual when staff set it", () => {
    expect(onSiteSource({ in_geofence: true })).toEqual({ kind: "auto", how: "geofence" });
    expect(onSiteSource({ in_geofence: null })).toEqual({ kind: "auto", how: "clock_in" });
    expect(onSiteSource(null, true)).toEqual({ kind: "auto", how: "site_sheet" });
    expect(onSiteSource({ manual_time_override: true, in_geofence: true })).toEqual({ kind: "manual", how: "staff" });
    expect(onSiteSource({ checked_in_by: "u1" })).toEqual({ kind: "manual", how: "staff" });
    expect(onSiteSource(null)).toBe(null);
    expect(howSetText({ kind: "auto", how: "geofence" }, { time: "0658" })).toBe("Auto — clocked in 0658 · geofence");
    expect(howSetText({ kind: "manual", how: "staff" }, { by: "Jaime", at: "0710" })).toBe("Manual — Jaime 0710");
    expect(howSetText({ kind: "auto", how: "site_sheet" }, {})).toBe("Auto — signed site sheet");
  });
  test("summary bar counts", () => {
    const s = daySummary([
      { status: "on_site", link: "confirmed", source: { kind: "auto", how: "clock_in" }, onRoster: true },
      { status: "on_site", link: null, source: { kind: "manual", how: "staff" }, onRoster: true },
      { status: "confirmed", link: "confirmed", onRoster: true },
      { status: "not_confirmed", link: "opened", onRoster: true },
      { status: "no_show", onRoster: true },
      { status: "cant_make_it", link: "declined", onRoster: false },
    ]);
    expect(s).toEqual({ assigned: 5, confirmed: 2, onSite: 2, auto: 1, manual: 1, notConfirmed: 1, cantMakeIt: 1, noShow: 1 });
  });
  test("a declined link shows on the day the person was due", () => {
    const day = (iso) => iso.slice(0, 10);
    expect(declinedOnDay({ report_at: "2026-12-12T13:00:00Z", declined_at: "2026-12-10T20:00:00Z" }, "2026-12-12", day)).toBe(true);
    expect(declinedOnDay({ report_at: "2026-12-12T13:00:00Z", declined_at: "2026-12-10T20:00:00Z" }, "2026-12-10", day)).toBe(false);
    expect(declinedOnDay({ report_at: null, declined_at: "2026-12-10T20:00:00Z" }, "2026-12-10", day)).toBe(true);
    expect(declinedOnDay({ report_at: "2026-12-12T13:00:00Z" }, "2026-12-12", day)).toBe(false);
  });
});
