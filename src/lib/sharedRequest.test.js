import { describe, expect, it } from "bun:test";
import { clearSharedRequests, sharedRequest } from "./sharedRequest";

describe("shared small look-ups (speed pass 2)", () => {
  it("sends one request for callers inside the window and a new one after it", async () => {
    clearSharedRequests();
    let calls = 0;
    const run = () => Promise.resolve(++calls);
    const a = sharedRequest("rate:u1", 1000, run, 0);
    const b = sharedRequest("rate:u1", 1000, run, 999);
    expect(await a).toBe(1); expect(await b).toBe(1); expect(calls).toBe(1);
    expect(await sharedRequest("rate:u1", 1000, run, 1000)).toBe(2);
    expect(await sharedRequest("rate:u2", 1000, run, 0)).toBe(3);
  });
  it("never keeps a failed answer", async () => {
    clearSharedRequests();
    let calls = 0;
    const fail = () => { calls++; return Promise.reject(new Error("offline")); };
    await sharedRequest("x", 1000, fail, 0).catch(() => {});
    await sharedRequest("x", 1000, fail, 1).catch(() => {});
    expect(calls).toBe(2);
  });
});
