import { describe, expect, test } from "bun:test";
import { TODAY_MARK_LABEL, skipReason, splitForToday, todayActions } from "./rosterToday";

const booked = { onRoster: true, hasStay: false, mark: null };
const onSite = { onRoster: true, hasStay: true, mark: null };
const off = { onRoster: false, hasStay: false, mark: null };

describe("roster day actions", () => {
  test("someone on the roster with no time today can be marked on site, day off, at other site or no-show", () => {
    const a = todayActions(booked);
    expect(a.markOnSite).toBe(true);
    expect(a.marks).toEqual(["day_off", "other_site", "no_show"]);
    expect(a.signature).toBe(false);
    expect(a.times).toBe(true);
  });
  test("the menu wording is Day off, At other site, No-show", () => {
    expect(TODAY_MARK_LABEL).toEqual({ day_off: "Day off", other_site: "At other site", no_show: "No-show" });
  });
  test("someone already on site gets signature link and times, never a second mark", () => {
    const a = todayActions(onSite);
    expect(a.markOnSite).toBe(false);
    expect(a.marks).toEqual([]);
    expect(a.signature).toBe(true);
    expect(a.times).toBe(true);
  });
  test("a day mark can be cleared and is not offered again", () => {
    const a = todayActions({ ...booked, mark: "no_show" });
    expect(a.clearMark).toBe(true);
    expect(a.marks).toEqual(["day_off", "other_site"]);
    expect(a.markOnSite).toBe(true);
  });
  test("people off the roster with no time today get no day action", () => {
    expect(todayActions(off)).toEqual({ markOnSite: false, marks: [], clearMark: false, signature: false, times: false });
  });
  test("bulk leaves out people already on site or off the roster and says why", () => {
    const rows = [{ id: 1, ...booked }, { id: 2, ...onSite }, { id: 3, ...off }, { id: 4, ...booked, mark: "no_show" }];
    expect(splitForToday(rows, "on_site").ok.map((r) => r.id)).toEqual([1, 4]);
    expect(splitForToday(rows, "day_off").ok.map((r) => r.id)).toEqual([1, 4]);
    const noShow = splitForToday(rows, "no_show");
    expect(noShow.ok.map((r) => r.id)).toEqual([1]);
    expect(noShow.skipped.map((r) => skipReason(r, "no_show"))).toEqual(["already on site today", "not on this roster", "already no-show"]);
  });
});
