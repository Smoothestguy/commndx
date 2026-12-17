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

describe("missing records and connection failures", () => {
  const { backoffStep, isConnectionFailure, isFinalAnswer, queryRetry, rememberOutcome, shouldRefetch } = require("./connectionState");
  const noRows = { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" };
  const offline = new TypeError("Failed to fetch");
  const q = (status, error = null, fetchStatus = "idle") => ({ state: { status, error, fetchStatus } });

  test("'no rows' is a final answer; network and server errors are not", () => {
    expect(isFinalAnswer(noRows)).toBe(true);
    for (const e of [offline, { code: "PGRST301" }, { code: "57014" }, { status: 500 }, null, undefined, "PGRST116"]) expect(isFinalAnswer(e)).toBe(false);
  });
  test("a missing record is never retried; real failures keep three retries", () => {
    expect([0, 1, 2, 3].map((n) => queryRetry(n, noRows))).toEqual([false, false, false, false]);
    expect([0, 1, 2, 3].map((n) => queryRetry(n, offline))).toEqual([true, true, true, false]);
  });
  test("a missing record is left out of the failed count and of every refetch", () => {
    expect(isConnectionFailure(q("error", noRows), false)).toBe(false);
    expect(shouldRefetch(q("error", noRows))).toBe(false);
    expect(isConnectionFailure(q("error", offline), false)).toBe(true);
    expect(shouldRefetch(q("error", offline))).toBe(true);
    expect(shouldRefetch(q("success"))).toBe(false);
    expect(shouldRefetch(q("pending", null, "fetching"))).toBe(false);
  });
  test("a real failure stays counted while it is asked for again, until data loads", () => {
    const failures = new WeakMap(); const query = {};
    const ev = (type, error) => ({ type: "updated", query, action: { type, error } });
    rememberOutcome(failures, ev("error", offline));
    expect(isConnectionFailure(q("pending", null, "fetching"), failures.has(query))).toBe(true);
    expect(isConnectionFailure(q("pending", null, "idle"), failures.has(query))).toBe(false);
    rememberOutcome(failures, ev("fetch"));
    expect(failures.has(query)).toBe(true);
    rememberOutcome(failures, ev("success"));
    expect(isConnectionFailure(q("pending", null, "fetching"), failures.has(query))).toBe(false);
    // First load, never failed: not a failure.
    expect(isConnectionFailure(q("pending", null, "fetching"), false)).toBe(false);
  });
  test("a final answer or a cancelled fetch is not remembered as a failure", () => {
    const failures = new WeakMap(); const query = {};
    rememberOutcome(failures, { type: "updated", query, action: { type: "error", error: { revert: true, silent: false } } });
    expect(failures.has(query)).toBe(false);
    rememberOutcome(failures, { type: "updated", query, action: { type: "error", error: offline } });
    rememberOutcome(failures, { type: "updated", query, action: { type: "error", error: noRows } });
    expect(failures.has(query)).toBe(false);
    rememberOutcome(failures, { type: "added", query });
    expect(failures.has(query)).toBe(false);
  });
  test("the backoff survives a refetch in progress: 5s, 10s, 20s, then 30s, reset only after data loads", () => {
    let attempt = 0; const waits = [];
    for (let i = 0; i < 5; i++) {
      const wait = backoffStep(attempt, { failing: true, busy: false });
      waits.push(wait.waitMs); attempt = wait.attempt + 1;      // the timer fires and a refetch starts
      const during = backoffStep(attempt, { failing: true, busy: true });
      expect(during).toEqual({ attempt, waitMs: null });        // nothing scheduled, count kept
      // Even if the count of failures momentarily reads zero mid-refetch, the count is kept.
      expect(backoffStep(attempt, { failing: false, busy: true }).attempt).toBe(attempt);
    }
    expect(waits).toEqual([5000, 10000, 20000, 30000, 30000]);
    expect(backoffStep(attempt, { failing: false, busy: false })).toEqual({ attempt: 0, waitMs: null });
    expect(backoffStep(0, { failing: true, busy: false }).waitMs).toBe(5000);
  });
});
