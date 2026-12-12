import { describe, expect, test } from "bun:test";
import { crewCounts, crewGroups, crewOf, inCrew, shiftLabel } from "./shiftCrew";

const people = (day, night, unset) => [
  ...Array.from({ length: day }, () => ({ s: "day" })), ...Array.from({ length: night }, () => ({ s: "night" })), ...Array.from({ length: unset }, () => ({ s: null })),
];

describe("day crew and night crew", () => {
  test("labels show the site's own shift times", () => {
    expect(shiftLabel({ key: "day", start: "07:00:00", end: "19:00" })).toBe("Day 0700–1900");
    expect(shiftLabel({ key: "night", start: "19:00", end: "07:00" })).toBe("Night 1900–0700");
  });
  test("three groups with counts, Not set first until it is empty", () => {
    const list = people(11, 7, 9);
    expect(crewCounts(list, (p) => p.s)).toEqual({ day: 11, night: 7, unset: 9 });
    expect(crewGroups(list, (p) => p.s, true).map((g) => [g.label, g.items.length])).toEqual([["Shift not set", 9], ["Day shift", 11], ["Night shift", 7]]);
    expect(crewGroups(people(11, 7, 0), (p) => p.s, true).map((g) => g.key)).toEqual(["day", "night"]);
  });
  test("a site with no night shift times has no Night group unless someone is already on nights", () => {
    expect(crewGroups(people(3, 0, 2), (p) => p.s, false).map((g) => g.key)).toEqual(["unset", "day"]);
    expect(crewGroups(people(3, 1, 0), (p) => p.s, false).map((g) => g.key)).toEqual(["day", "night"]);
  });
  test("filters: Only Day and Only Night leave out people with no shift", () => {
    expect(crewOf("evening")).toBe("unset");
    expect([inCrew("day", "day"), inCrew(null, "day"), inCrew("night", "day"), inCrew(null, "all"), inCrew(null, "unset")]).toEqual([true, false, false, true, true]);
  });
});
