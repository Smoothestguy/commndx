import { describe, expect, it } from "bun:test";
import { createIdBatcher } from "./idBatcher";

describe("one request per screen instead of one per row (speed pass 2)", () => {
  it("fetches every id asked in the same moment together and gives each caller its own row", async () => {
    const calls = [];
    const load = createIdBatcher(async (ids) => { calls.push(ids); return ids.filter((i) => i !== "none").map((i) => ({ bill_id: i, v: i + "!" })); }, (r) => r.bill_id, { waitMs: 1 });
    const out = await Promise.all([load("a"), load("b"), load("a"), load("none")]);
    expect(calls).toEqual([["a", "b", "none"]]);
    expect(out.map((r) => r?.v ?? null)).toEqual(["a!", "b!", "a!", null]);
  });
  it("splits long lists into chunks and passes a failure to the callers of that chunk", async () => {
    const calls = [];
    const load = createIdBatcher(async (ids) => { calls.push(ids.length); if (ids.includes("x2")) throw new Error("down"); return ids.map((i) => ({ id: i })); }, (r) => r.id, { chunk: 2, waitMs: 1 });
    const res = await Promise.allSettled(["x0", "x1", "x2"].map(load));
    expect(calls).toEqual([2, 1]);
    expect(res.map((r) => r.status)).toEqual(["fulfilled", "fulfilled", "rejected"]);
  });
});
