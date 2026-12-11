import { describe, expect, test } from "bun:test";
import { COMPANY_TEXT_E164, formatCompanyPhone, smsHref } from "./companyContact";
import { punchDevices, readDevices, rememberDevice, rememberDays } from "./linkGate";
import { shortLocation } from "./applyPage";
import { stampLines } from "./onSiteStamp";

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };

describe("company contact number", () => {
  test("is the company text line, never the owner's personal number", () => {
    expect(COMPANY_TEXT_E164).toBe("+18555015395");
    expect(formatCompanyPhone(COMPANY_TEXT_E164)).toBe("(855) 501-5395");
  });
  test("links open the texting app, with JOBS prefilled where asked", () => {
    expect(smsHref(COMPANY_TEXT_E164)).toBe("sms:+18555015395");
    expect(smsHref(COMPANY_TEXT_E164, "JOBS")).toBe("sms:+18555015395?&body=JOBS");
  });
});

describe("punch device key", () => {
  test("this phone's own key is created once, kept, and sent first", () => {
    const s = mem();
    const first = punchDevices(s);
    expect(first).toHaveLength(1);
    expect(first[0].length).toBeGreaterThanOrEqual(20);
    rememberDevice("v".repeat(32), s);
    expect(punchDevices(s)).toEqual([first[0], "v".repeat(32)]);
    expect(readDevices(s)).toEqual(["v".repeat(32)]); // the silent key is never sent to other links
  });
  test("storage that forgets sends no silent key", () => {
    expect(punchDevices({ getItem: () => null, setItem: () => {} })).toEqual([]);
  });
});

describe("remembered devices", () => {
  test("signing links 90 days, punch 180, every other link 14", () => {
    expect(rememberDays("timesheet")).toBe(90);
    expect(rememberDays("document")).toBe(90);
    expect(rememberDays("punch")).toBe(180);
    for (const k of ["invite", "confirm", "profile", "onboarding", "edit"]) expect(rememberDays(k)).toBe(14);
  });
});

describe("apply page location", () => {
  test("city, comma, state code", () => {
    expect(shortLocation("West Palm Beach Florida")).toBe("West Palm Beach, FL");
    expect(shortLocation("Yuma, AZ 85365, USA")).toBe("Yuma, AZ");
    expect(shortLocation("900 Lobo Ln, Little Elm, TX, 75068")).toBe("Little Elm, TX");
  });
});

describe("signed-on-site stamp", () => {
  test("names the supervisor and the time, never imitates a signature", () => {
    expect(stampLines("Jaime Garcia", new Date(2026, 11, 10, 6, 5))).toEqual(["SIGNED ON SITE", "Verified by Jaime Garcia", "12/10/2026 0605"]);
  });
});
