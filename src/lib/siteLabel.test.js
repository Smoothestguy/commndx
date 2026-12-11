import { describe, expect, test } from "bun:test";
import { siteChips, siteLabel } from "./siteLabel";

describe("site chips on applicant cards", () => {
  test("site number first, then a short name", () => {
    expect(siteLabel("5052-FL-WPB-Garner")).toBe("5052 · FL-WPB-Garner");
    expect(siteLabel("Garner-5018")).toBe("5018 · Garner");
    expect(siteLabel("Palm Beach-Traffic Barrier #5052")).toBe("5052 · Palm Beach-Traffic Barrier");
    expect(siteLabel("EM-5056-Lemoine-LSA")).toBe("5056 · EM - Lemoine-LSA");
    expect(siteLabel("Palm Beach-Traffic Barrier Set Up")).toBe("Palm Beach-Traffic Barrier Se…");
  });
  test("pending sites say so, and extra sites collapse into +N more", () => {
    const sites = [
      { assignment_id: "a", location_id: "1", name: "5052-FL-WPB-Garner", status: "active" },
      { assignment_id: "b", location_id: "2", name: "Garner-5018", status: "pending" },
      { assignment_id: "c", location_id: "3", name: "5049-FCOCO-", status: "pending" },
      { assignment_id: "d", location_id: "4", name: "Tiger Dam", status: "pending" },
    ];
    const chips = siteChips(sites);
    expect(chips.shown.map((c) => c.label)).toEqual(["5052 · FL-WPB-Garner", "5018 · Garner (pending)"]);
    expect(chips.more).toBe(2);
  });
  test("no assignment shows nothing", () => {
    expect(siteChips([])).toEqual({ shown: [], more: 0 });
    expect(siteChips(null)).toEqual({ shown: [], more: 0 });
  });
});
