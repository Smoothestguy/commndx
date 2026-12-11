import { expect, test } from "bun:test";
import { postingMatches, postingPlace } from "./postingSearch";

const row = { project_task_orders: { title: "West Palm Beach Traffic Barriers", location_address: "West Palm Beach Florida", projects: { name: "November FL Flood" },
  project_locations: { name: "Palm Beach-Traffic Barrier Set Up", project_number: "5052", city: "West Palm Beach" }, task_order_positions: [{ position_label: "Chain Link Fence Installer" }] } };

test("a posting is found by title words, site number, site, project or a position", () => {
  for (const term of ["West Palm", "Traffic", "5052", "traffic 5052", "  WEST   palm ", "november", "set up", "fence"]) expect(postingMatches(row, term)).toBe(true);
});
test("every typed word must match, and an empty search matches all", () => {
  expect(postingMatches(row, "West Tampa")).toBe(false);
  expect(postingMatches(row, "5053")).toBe(false);
  expect(postingMatches(row, "")).toBe(true);
});
test("a posting without a site is still found by title and says so", () => {
  const bare = { project_task_orders: { title: "Water Barrier installation personnel", projects: { name: "November FL Flood" }, project_locations: null } };
  expect(postingMatches(bare, "water barrier")).toBe(true);
  expect(postingPlace(bare)).toBe("November FL Flood · No site yet");
  expect(postingPlace(row)).toBe("November FL Flood · Palm Beach-Traffic Barrier Set Up · #5052");
});
