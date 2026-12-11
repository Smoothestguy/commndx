import { describe, expect, test } from "bun:test";
import { TAB_STATUSES, PHONE_PAGE_SIZE, applicantSearchClauses, badgeCount } from "./phoneApplications";
import { tabOf } from "./applicationTabs";

describe("phone applicants list", () => {
  test("every status the server filters on belongs to that tab, and no status is in two tabs", () => {
    const seen = new Set();
    for (const [tab, statuses] of Object.entries(TAB_STATUSES)) for (const s of statuses) {
      expect(tabOf(s)).toBe(tab);
      expect(seen.has(s)).toBe(false); seen.add(s);
    }
    expect([...seen].sort()).toEqual(["approved", "needs_info", "rejected", "reviewing", "submitted", "updated"]);
  });
  test("loads 30 at a time", () => { expect(PHONE_PAGE_SIZE).toBe(30); });
  test("search: one filter per word, at most three, with filter characters removed", () => {
    expect(applicantSearchClauses("  ")).toEqual([]);
    expect(applicantSearchClauses("ana (lopez),% x y")).toHaveLength(3);
    expect(applicantSearchClauses("o'neil")[0]).toContain("last_name.ilike.%o'neil%");
    expect(applicantSearchClauses("a,b)")[0]).toBe("first_name.ilike.%ab%,last_name.ilike.%ab%,email.ilike.%ab%,phone.ilike.%ab%");
  });
  test("a phone number matches on its last four digits", () => {
    expect(applicantSearchClauses("555-123-4567")).toEqual(["phone.ilike.%4567"]);
  });
  test("badge caps at 99+ and hides zero", () => {
    expect(badgeCount(0)).toBe(""); expect(badgeCount(7)).toBe("7"); expect(badgeCount(140)).toBe("99+");
  });
});
