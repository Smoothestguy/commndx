import { describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { moveApplicationStatus, moveStatusInList } from "./applicationStatusCache";

const posting = { project_task_orders: { project_id: "p1" } };
const A = { id: "a", status: "submitted", job_posting_id: "jp1", applicants: { id: "ap-a", status: "new" }, job_postings: posting };
const B = { id: "b", status: "submitted", job_posting_id: "jp1", applicants: { id: "ap-b", status: "new" }, job_postings: posting };
const C = { id: "c", status: "approved", job_posting_id: "jp1", applicants: { id: "ap-c", status: "approved" }, job_postings: posting };
const pending = (list) => list.filter((r) => ["submitted", "reviewing", "needs_info", "updated"].includes(r.status)).map((r) => r.id);
const withStatus = (list, s) => list.filter((r) => r.status === s).map((r) => r.id);

describe("a status change moves the person to the right tab without a reload", () => {
  test("approve: leaves Pending, appears under Approved, counts follow", () => {
    const list = [A, B, C];
    const next = moveStatusInList(list, { projectId: "p1" }, "a", "approved", A, "approved");
    expect(pending(next)).toEqual(["b"]);
    expect(withStatus(next, "approved")).toEqual(["a", "c"]);
    expect(next[0].applicants.status).toBe("approved");
    expect(next[1]).toBe(B); // other rows untouched
    expect(list[0].status).toBe("submitted"); // input not mutated
  });
  test("reject and needs info move to their own tabs", () => {
    expect(withStatus(moveStatusInList([A, B], undefined, "b", "rejected"), "rejected")).toEqual(["b"]);
    const info = moveStatusInList([A, B], undefined, "a", "needs_info");
    expect(withStatus(info, "needs_info")).toEqual(["a"]);
    expect(withStatus(info, "submitted")).toEqual(["b"]);
  });
  test("a list filtered to one status drops the row that left it and gains the row that joined it", () => {
    expect(moveStatusInList([A, B], { status: "submitted" }, "a", "approved", A).map((r) => r.id)).toEqual(["b"]);
    const joined = moveStatusInList([C], { status: "approved" }, "a", "approved", A);
    expect(joined.map((r) => r.id)).toEqual(["a", "c"]);
    expect(joined[0].status).toBe("approved");
  });
  test("a list for another posting or project is not given the row", () => {
    const other = [C];
    expect(moveStatusInList(other, { status: "approved", postingId: "jp2" }, "a", "approved", A)).toBe(other);
    expect(moveStatusInList(other, { status: "approved", projectId: "p2" }, "a", "approved", A)).toBe(other);
    expect(moveStatusInList(other, { postingId: "jp2" }, "zzz", "approved", null)).toBe(other);
  });
  test("bulk: every approved id moves in every cached list at once", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["applications", { status: undefined, projectId: undefined }], [A, B, C]);
    qc.setQueryData(["applications", { status: "submitted" }], [A, B]);
    qc.setQueryData(["applications", { status: "approved" }], [C]);
    for (const id of ["a", "b"]) await moveApplicationStatus(qc, id, "approved", "approved");
    expect(pending(qc.getQueryData(["applications", { status: undefined, projectId: undefined }]))).toEqual([]);
    expect(qc.getQueryData(["applications", { status: "submitted" }])).toEqual([]);
    expect(qc.getQueryData(["applications", { status: "approved" }]).map((r) => r.id).sort()).toEqual(["a", "b", "c"]);
  });
});
