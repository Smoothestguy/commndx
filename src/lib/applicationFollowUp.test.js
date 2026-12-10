import { expect, test } from "bun:test";
import { followUpOf } from "./applicationFollowUp";

const NOW = new Date("2026-12-10T12:00:00Z").getTime();
const hired = new Set(["has-worker"]);

test("approved with no worker record is flagged; with one it is not", () => {
  expect(followUpOf({ status: "approved", applicant_id: "no-worker" }, hired, NOW)).toBe("not_hired");
  expect(followUpOf({ status: "approved", applicant_id: "has-worker" }, hired, NOW)).toBeNull();
  expect(followUpOf({ status: "submitted", applicant_id: "no-worker" }, hired, NOW)).toBeNull();
});
test("nothing is flagged as not hired before the worker list has loaded", () => {
  expect(followUpOf({ status: "approved", applicant_id: "no-worker" }, undefined, NOW)).toBeNull();
});
test("needs info is flagged only after more than 7 days", () => {
  expect(followUpOf({ status: "needs_info", applicant_id: "a", updated_at: "2026-12-02T11:00:00Z" }, hired, NOW)).toBe("needs_info_stale");
  expect(followUpOf({ status: "needs_info", applicant_id: "a", updated_at: "2026-12-04T12:00:00Z" }, hired, NOW)).toBeNull();
});
