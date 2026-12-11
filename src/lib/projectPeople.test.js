import { describe, expect, test } from "bun:test";
import { assignedView, readSegment, recruitingView, saveSegment, SEGMENT_KEY } from "./projectPeople";

const postings = [
  { id: "p1", title: "Laborer - Site 5052", is_open: true, request_id: "r1", location_id: "L1" },
  { id: "p2", title: "laborer -  site 5052", is_open: true, request_id: "r2", location_id: "L1" },
  { id: "p3", title: "Flagger", is_open: true, request_id: "r3", location_id: null },
  { id: "p4", title: "Old closed posting", is_open: false, request_id: "r4", location_id: "L2" },
];
const app = (id, posting, status, applicant, first = "A", last = id) => ({ id, job_posting_id: posting, status, applicant_id: applicant, first_name: first, last_name: last });
const asg = (id, person, loc, status, applicant, source = null) => ({ id, personnel_id: person, location_id: loc, status, applicant_id: applicant, source_application_id: source, first_name: "P", last_name: person });

describe("project People tab", () => {
  test("defaults to Assigned and remembers the choice per device", () => {
    const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
    expect(readSegment()).toBe("assigned");
    saveSegment("recruiting"); expect(store[SEGMENT_KEY]).toBe("recruiting"); expect(readSegment()).toBe("recruiting");
    globalThis.localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readSegment()).toBe("assigned"); expect(() => saveSegment("recruiting")).not.toThrow();
  });

  test("people on a roster are not in Recruiting; approved with no site is Approved – not assigned", () => {
    const apps = [
      app("a1", "p1", "submitted", "x1"), app("a2", "p1", "needs_info", "x2"), app("a3", "p1", "approved", "x3", "Ana", "Free"),
      app("a4", "p1", "approved", "x4"), app("a5", "p1", "approved", "x5"), app("a6", "p1", "rejected", "x6"), app("a7", "p3", "updated", "x7"),
      app("a8", "p3", "submitted", "x4"), // x4 is on a roster: not shown again as new
    ];
    const roster = [asg("s1", "w4", "L1", "active", "x4", "a4"), asg("s2", "w5", "L1", "pending", "x5", "a5"), asg("s3", "w9", "L2", "unassigned", "x1")];
    const v = recruitingView(postings, apps, roster, ["L2", "L1"]);
    expect(v.total).toBe(4); // x1, x2, x3, x7
    expect(v.blocks.map((b) => b.locationId)).toEqual(["L1", null]); // closed posting with nobody waiting is not listed; No site yet last
    const p1 = v.blocks[0].postings.find((p) => p.id === "p1");
    expect([p1.fresh, p1.needsInfo, p1.approved, p1.pending]).toEqual([1, 1, 1, 1]);
    expect(p1.unassigned).toEqual([{ applicationId: "a3", name: "Ana Free" }]);
    expect(v.blocks[1].postings[0].fresh).toBe(1);
  });

  test("an open posting with the same title as another open posting on the project is a possible duplicate", () => {
    const more = [...postings,
      { id: "p5", title: "Flagger ", is_open: true, request_id: "r5", location_id: "L1" }, // same title on another site of the project
      { id: "p6", title: "Flagger", is_open: false, request_id: "r6", location_id: null }];
    const v = recruitingView(more, [app("a1", "p6", "submitted", "x1")], [], ["L1"]);
    const dup = Object.fromEntries(v.blocks.flatMap((b) => b.postings).map((p) => [p.id, p.duplicate]));
    expect(dup).toEqual({ p1: true, p2: true, p3: true, p5: true, p6: false }); // closed postings are never flagged
  });

  test("possible duplicate is project-wide: open postings with no site get the badge too", () => {
    const title = "Water Barrier installation personnel";
    const three = [
      { id: "w1", title, is_open: true, request_id: "r1", location_id: "L1" },
      { id: "w2", title, is_open: true, request_id: "r2", location_id: null },
      { id: "w3", title, is_open: true, request_id: null, location_id: null },
      { id: "w4", title: "Flagger", is_open: true, request_id: null, location_id: null }];
    const v = recruitingView(three, [], [], ["L1"]);
    const dup = Object.fromEntries(v.blocks.flatMap((b) => b.postings).map((p) => [p.id, p.duplicate]));
    expect(dup).toEqual({ w1: true, w2: true, w3: true, w4: false });
  });

  test("the summary line counts open postings, new and approved", () => {
    const v = recruitingView(postings, [app("a1", "p1", "submitted", "x1"), app("a2", "p3", "approved", "x2"), app("a3", "p4", "submitted", "x3")], [], ["L1", "L2"]);
    expect(v.totals).toEqual({ open: 3, fresh: 2, approved: 1 });
    expect(v.blocks.map((b) => [b.locationId, b.open])).toEqual([["L1", 2], ["L2", 0], [null, 1]]);
  });

  test("Assigned groups by site, active then pending onboarding, and counts each person once", () => {
    const roster = [asg("s1", "w1", "L1", "active", "x1"), asg("s2", "w2", "L1", "pending", "x2"), asg("s3", "w1", "L2", "active", "x1"), asg("s4", "w3", "L2", "unassigned", "x3")];
    const v = assignedView(roster, ["L1", "L2"]);
    expect(v.total).toBe(2);
    expect(v.blocks.map((b) => [b.locationId, b.active.length, b.pending.length])).toEqual([["L1", 1, 1], ["L2", 1, 0]]);
  });
});
