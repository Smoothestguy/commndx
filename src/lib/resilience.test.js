import { describe, expect, test } from "bun:test";
import { connectionNotice, dataRetryDelayMs } from "./connectionState";
import { needsSiteRequests } from "./needsSite";

describe("connection notice", () => {
  test("a failed role lookup shows Reconnecting, ahead of failed data", () => {
    expect(connectionNotice({ signedIn: true, roleError: true, failedQueries: 3 })).toBe("reconnecting");
    expect(connectionNotice({ signedIn: true, roleError: false, failedQueries: 2 })).toBe("failed-data");
    expect(connectionNotice({ signedIn: true, roleError: false, failedQueries: 0 })).toBeNull();
    expect(connectionNotice({ signedIn: false, roleError: true, failedQueries: 5 })).toBeNull();
  });
  test("data retries back off and cap at 30 seconds", () => {
    expect([0, 1, 2, 3, 9].map(dataRetryDelayMs)).toEqual([5000, 10000, 20000, 30000, 30000]);
  });
});

describe("Needs a site", () => {
  const live = { name: "Flood", deleted_at: null, archived_at: null, status: "active", stage: "active" };
  const sites = [{ id: "s1", name: "B site", project_id: "p1", status: "active" }, { id: "s2", name: "A site", project_id: "p1", status: "active" }, { id: "s3", name: "Closed", project_id: "p1", status: "closed" }];
  test("lists only unlinked requests on live projects, open postings first, active sites only", () => {
    const out = needsSiteRequests([
      { id: "r1", title: "Zed", project_id: "p1", location_id: null, projects: live, job_postings: [{ is_open: false }] },
      { id: "r2", title: "Alpha", project_id: "p1", location_id: null, projects: live, job_postings: [{ is_open: true }] },
      { id: "r3", title: "Linked", project_id: "p1", location_id: "s1", projects: live, job_postings: [{ is_open: true }] },
      { id: "r4", title: "Archived", project_id: "p1", location_id: null, projects: { ...live, archived_at: "2026-01-01" }, job_postings: [] },
      { id: "r5", title: "No sites", project_id: "p2", location_id: null, projects: live, job_postings: [] },
    ], sites);
    expect(out.map((r) => r.id)).toEqual(["r2", "r1"]);
    expect(out[0].sites.map((s) => s.name)).toEqual(["A site", "B site"]);
  });
});
