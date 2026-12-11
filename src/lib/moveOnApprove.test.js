import { describe, expect, test } from "bun:test";
import { defaultMoves, hasOtherJob, jobLabel, movesFor, onSiteAt } from "./moveOnApprove";

const job = (project_id, extra = {}) => ({ personnel_id: "w1", project_id, project_name: `Project ${project_id}`, locations: ["Camp A"], since: "2026-11-02T12:00:00Z", on_site_at: null, ...extra });
const person = (jobs, also_approved = []) => ({ application_id: "app1", name: "Ana Diaz", this_job: "Tiger Dam", personnel_ids: ["w1"], jobs, also_approved });

describe("approving someone who is active on another job", () => {
  test("no other assignment and no other approval: no prompt", () => {
    expect(hasOtherJob(person([]))).toBe(false);
  });
  test("an active assignment or an approval on another open posting triggers the prompt", () => {
    expect(hasOtherJob(person([job("p2")]))).toBe(true);
    expect(hasOtherJob(person([], ["Debris Crew"]))).toBe(true);
  });
  test("Move here: every other job is ticked by default", () => {
    expect(defaultMoves(person([job("p2"), job("p3")]))).toEqual([{ personnel_id: "w1", project_id: "p2" }, { personnel_id: "w1", project_id: "p3" }]);
  });
  test("only ticked jobs are unassigned; Keep both unassigns nothing", () => {
    const p = person([job("p2"), job("p3")]);
    expect(movesFor(p, ["p3"])).toEqual([{ personnel_id: "w1", project_id: "p3" }]);
    expect(movesFor(p, [])).toEqual([]);
  });
  test("on site now: never moved, even if ticked (bulk default is Keep both)", () => {
    const p = person([job("p2", { on_site_at: "Camp A" }), job("p3")]);
    expect(onSiteAt(p)).toBe("Camp A");
    expect(defaultMoves(p)).toEqual([]);
    expect(movesFor(p, ["p2", "p3"])).toEqual([]);
  });
  test("the prompt names Project – Location", () => {
    expect(jobLabel(job("p2"))).toBe("Project p2 – Camp A");
    expect(jobLabel(job("p2", { locations: [] }))).toBe("Project p2");
  });
});

describe("a different site of the same project is a different job", () => {
  const sameProject = job("p1", { same_project: true, locations: ["Site A"], project_name: "Flood Event" });
  test("active on Site A, approved for Site B in the same project: the prompt shows", () => {
    expect(hasOtherJob(person([sameProject]))).toBe(true);
    expect(jobLabel(sameProject)).toBe("Flood Event – Site A");
  });
  test("Move here is the default; Keep both unassigns nothing", () => {
    const p = person([sameProject]);
    expect(defaultMoves(p)).toEqual([{ personnel_id: "w1", project_id: "p1" }]);
    expect(movesFor(p, [])).toEqual([]);
  });
  test("on site now at the other site: never moved", () => {
    const p = person([job("p1", { same_project: true, on_site_at: "Site A" })]);
    expect(defaultMoves(p)).toEqual([]);
    expect(movesFor(p, ["p1"])).toEqual([]);
  });
});
