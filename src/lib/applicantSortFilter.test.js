import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { DEFAULT_PREFS, NO_FILTERS, SORTS, activeChips, cleanPrefs, effectiveSort, prefsKey, serverFilters } from "./applicantSortFilter";

const prefs = (filters = {}, sort = "newest") => ({ sort, filters: { ...NO_FILTERS, ...filters } });

describe("applicants sort & filter", () => {
  test("offers the seven sorts, newest first by default", () => {
    expect(SORTS.map((s) => s.label)).toEqual(["Newest first", "Oldest first", "Name A–Z", "Name Z–A", "Last name A–Z", "City A–Z", "Closest to site"]);
    expect(DEFAULT_PREFS.sort).toBe("newest");
  });
  test("closest to site only counts when a site is selected", () => {
    expect(effectiveSort("closest", false)).toBe("newest");
    expect(effectiveSort("closest", true)).toBe("closest");
    expect(activeChips(prefs({}, "closest"), false)).toEqual([]);
    expect(activeChips(prefs({}, "closest"), true).map((c) => c.label)).toEqual(["Sort: Closest to site"]);
  });
  test("filters combine and only the set ones reach the server", () => {
    expect(serverFilters(NO_FILTERS)).toEqual({});
    expect(serverFilters({ ...NO_FILTERS, sex: ["female", "none"], photo: "no", states: ["FL", "TX"], lang: ["es"], onboarding: ["done"], assigned: "yes", returning: "no", sizes: "yes" }))
      .toEqual({ sex: ["female", "none"], photo: "no", states: ["FL", "TX"], lang: ["es"], onboarding: ["done"], assigned: "yes", returning: "no", sizes: "yes" });
  });
  test("applied: today, last 7 days, last 30 days and custom use calendar days", () => {
    const now = new Date(2026, 11, 12, 15, 30);
    expect(serverFilters({ ...NO_FILTERS, applied: "today" }, now)).toEqual({ applied_from: new Date(2026, 11, 12).toISOString() });
    expect(serverFilters({ ...NO_FILTERS, applied: "7" }, now)).toEqual({ applied_from: new Date(2026, 11, 6).toISOString() });
    expect(serverFilters({ ...NO_FILTERS, applied: "30" }, now)).toEqual({ applied_from: new Date(2026, 10, 13).toISOString() });
    expect(serverFilters({ ...NO_FILTERS, applied: "custom", from: "2026-12-01", to: "2026-12-05" }, now))
      .toEqual({ applied_from: new Date(2026, 11, 1).toISOString(), applied_to: new Date(2026, 11, 6).toISOString() });
  });
  test("each active choice is one removable chip and the count is the number of chips", () => {
    const p = prefs({ sex: ["male"], photo: "yes", states: ["FL", "LA"], applied: "7", assigned: "no" }, "last_az");
    const chips = activeChips(p, false);
    expect(chips.map((c) => c.label)).toEqual(["Sort: Last name A–Z", "Sex: Male", "Has photo", "State: FL", "State: LA", "Applied: last 7 days", "Assigned to a site: No"]);
    const after = chips.find((c) => c.key === "state:FL").remove(p);
    expect(after.filters.states).toEqual(["LA"]);
    expect(chips[0].remove(p).sort).toBe("newest");
    expect(activeChips(DEFAULT_PREFS, true)).toEqual([]);
  });
  test("remembered per user; unknown stored values fall back to the defaults", () => {
    expect(prefsKey("u1")).not.toBe(prefsKey("u2"));
    expect(cleanPrefs({ sort: "random", filters: { sex: ["male", "x"], photo: "maybe", states: ["fl"], applied: "custom", from: "bad", to: "2026-12-05" } }))
      .toEqual({ sort: "newest", filters: { ...NO_FILTERS, sex: ["male"], states: ["FL"], applied: "custom", to: "2026-12-05" } });
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS);
  });
  test("the database applies filters across all pages and to the tab totals", () => {
    const dir = "drizzle/migrations";
    const sql = readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith("applicants_sort_and_filter.sql"))}`, "utf8");
    for (const key of ["'sex'", "'photo'", "'returning'", "'sizes'", "'states'", "'applied_from'", "'applied_to'", "'lang'", "'onboarding'", "'assigned'"]) expect(sql).toContain(key);
    for (const sort of ["closest", "oldest", "name_az", "name_za", "last_az", "city_az"]) expect(sql).toContain(`'${sort}'`);
    expect(sql).toMatch(/applications_list_counts[\s\S]*FROM public\.applications_list_rows\(p_search, p_project, p_posting, p_experience, p_location, p_filters, p_fold\)/);
    for (const file of ["src/hooks/usePhoneApplications.ts", "src/hooks/useApplicationsPaged.ts"]) {
      const code = readFileSync(file, "utf8");
      expect(code).toContain("applications_list_page");
      expect(code).toContain("applications_list_counts");
    }
  });
});
