import { describe, it, expect } from "bun:test";
import { contactsNeedingCode, normalizePhone, normalizeEmail, sendContactCode, SEND_TEXT, sendText } from "./contactVerification";

describe("contactsNeedingCode", () => {
  it("email link + same email → only phone needs a code", () => {
    expect(contactsNeedingCode("email", { email: "a@b.com", phone: "5551234567" }, { email: " A@B.com", phone: "(555) 123-4567" })).toMatchObject({ email: false, phone: true, emailProven: true });
  });
  it("sms link + same phone → only email needs a code", () => {
    expect(contactsNeedingCode("sms", { email: "a@b.com", phone: "5551234567" }, { email: "a@b.com", phone: "+1 555 123 4567" })).toMatchObject({ email: true, phone: false, phoneProven: true });
  });
  it("changing the link's contact requires a code for it", () => {
    expect(contactsNeedingCode("email", { email: "a@b.com" }, { email: "new@b.com", phone: "5551234567" })).toMatchObject({ email: true, phone: true });
  });
  it("normalizes", () => { expect(normalizePhone("1-555-123-4567")).toBe("5551234567"); expect(normalizeEmail(" X@Y.Z ")).toBe("x@y.z"); });
});

describe("sendContactCode retries", () => {
  const ctx = { kind: "onboarding", token: "t".repeat(12) };
  const run = async (answers) => {
    const waits = []; let calls = 0; const bodies = [];
    const r = await sendContactCode(ctx, "phone", "5550100000", "en", { step: 8, wait: async (ms) => { waits.push(ms); }, invoke: async (b) => { bodies.push(b); const a = answers[Math.min(calls++, answers.length - 1)]; if (a === "throw") throw new Error("offline"); return a; } });
    return { r, waits, calls, bodies };
  };
  const ok = { data: { sent: true, verification_id: "v1" }, error: null };
  it("a network error is retried twice with a pause, then the code goes out", async () => {
    const x = await run(["throw", { data: null, error: { context: { status: 503 } } }, ok]);
    expect(x.r).toEqual({ sent: true, verification_id: "v1" }); expect(x.calls).toBe(3); expect(x.waits).toEqual([1000, 3000]);
    expect(x.bodies[0].step).toBe(8);
  });
  it("after two retries the worker sees a try-again message", async () => {
    const x = await run(["throw"]);
    expect(x.r).toEqual({ sent: false, reason: "network" }); expect(x.calls).toBe(3);
  });
  it("a refusal is shown at once with its real reason, never retried", async () => {
    const x = await run([{ data: { sent: false, reason: "link_locked" }, error: null }]);
    expect(x.r).toEqual({ sent: false, reason: "link_locked" }); expect(x.calls).toBe(1);
    const y = await run([{ data: null, error: { context: { status: 403 } } }]);
    expect(y.r).toEqual({ sent: false, reason: "error" }); expect(y.calls).toBe(1);
  });
  it("both languages have every message, and say Try again", () => {
    expect(Object.keys(SEND_TEXT.es).sort()).toEqual(Object.keys(SEND_TEXT.en).sort());
    expect(SEND_TEXT.en.tryAgain).toBe("Try again"); expect(sendText().tryAgain).toBe("Try again / Intentar de nuevo");
    expect(SEND_TEXT.en.error).not.toContain("reach the server");
  });
});
