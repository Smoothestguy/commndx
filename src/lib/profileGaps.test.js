import { describe, expect, it } from "bun:test";
import { PROFILE_TEXT, cleanProfilePatch, countedGaps, isIncomplete, missingRequired, patchHasAnswers } from "./profileGaps";

const gaps = [
  { gap: "photo", level: "required" }, { gap: "terms", level: "required" }, { gap: "zip", level: "required" },
  { gap: "availability", level: "recommended" }, { gap: "sms_consent", level: "optional" }, { gap: "email", level: "optional" },
];

describe("finish your profile", () => {
  it("blocks only on required gaps; text consent and email never block", () => {
    expect(missingRequired(gaps, {})).toEqual(["photo", "terms", "zip"]);
    expect(missingRequired(gaps, { photo_url: "x", biometric_consent: true, terms: true, zip: "77002" })).toEqual([]);
    expect(missingRequired([{ gap: "sms_consent", level: "optional" }, { gap: "availability", level: "recommended" }], {})).toEqual([]);
  });
  it("a photo without its biometric consent does not count and is never sent", () => {
    expect(missingRequired([{ gap: "photo", level: "required" }], { photo_url: "x" })).toEqual(["photo"]);
    expect(cleanProfilePatch({ photo_url: "x" })).toEqual({});
    expect(cleanProfilePatch({ photo_url: "x", biometric_consent: true })).toEqual({ photo_url: "x", biometric_consent: true });
  });
  it("the apply form's own ZIP and email fields can be skipped on the card", () => {
    expect(missingRequired(gaps, { photo_url: "x", biometric_consent: true, terms: true }, ["zip", "email"])).toEqual([]);
  });
  it("a ZIP must be five digits", () => {
    expect(missingRequired([{ gap: "zip", level: "required" }], { zip: "7700" })).toEqual(["zip"]);
  });
  it("optional gaps alone do not make a profile incomplete", () => {
    expect(isIncomplete([{ gap: "sms_consent", level: "optional" }, { gap: "work_auth", level: "optional" }])).toBe(false);
    expect(isIncomplete([{ gap: "availability", level: "recommended" }])).toBe(true);
    expect(countedGaps(gaps).map((g) => g.gap)).toEqual(["photo", "terms", "zip", "availability"]);
  });
  it("unchecked boxes and empty fields are not sent", () => {
    expect(cleanProfilePatch({ terms: false, sms_consent: false, email: "  ", zip: "", available_start: "" })).toEqual({});
    expect(patchHasAnswers({ language: "es" })).toBe(false);
    expect(patchHasAnswers({ terms: true })).toBe(true);
  });
  it("Spanish has every string English has", () => {
    expect(Object.keys(PROFILE_TEXT.es).sort()).toEqual(Object.keys(PROFILE_TEXT.en).sort());
    for (const [k, v] of Object.entries(PROFILE_TEXT.es)) if (typeof v === "string") expect(v.length, k).toBeGreaterThan(0);
  });
});
