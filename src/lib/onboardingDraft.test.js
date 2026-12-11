import { expect, test } from "bun:test";
import { changedOnly, draftAnswers, draftSecrets, draftSignatures, filledOrSaved, savedLabel, savedToUse } from "./onboardingDraft";

const form = { first_name: "ZZ TEST", ssn_full: "123456789", itin: "", bank_routing_number: "021000021", bank_account_number: "12", tax_ein: "", date_of_birth: "1990-01-02",
  direct_deposit_signature: "data:image/png;base64,AAAA", w9_signature: null, ica_signature: null, documents: [{ path: "p" }] };

test("plain saved answers never contain SSN, ITIN, bank numbers, EIN, date of birth or signatures", () => {
  const a = draftAnswers(form, { agreedToTerms: true });
  for (const k of ["ssn_full", "itin", "bank_routing_number", "bank_account_number", "tax_ein", "date_of_birth", "direct_deposit_signature", "w9_signature", "ica_signature"]) expect(k in a).toBe(false);
  expect(a.first_name).toBe("ZZ TEST"); expect(a.agreedToTerms).toBe(true); expect(JSON.stringify(a)).not.toContain("123456789");
});
test("only complete sensitive values are sent for encryption", () => {
  expect(draftSecrets(form)).toEqual({ dob: "1990-01-02", ssn: "123456789", routing: "021000021" });
  expect(draftSecrets({ ...form, itin: "812345678" }).itin).toBeUndefined();
  expect(draftSignatures(form)).toEqual({ dd: "data:image/png;base64,AAAA" });
  expect(changedOnly({ ssn: "1", dob: "2" }, { ssn: "1" })).toEqual({ dob: "2" });
});
test("a saved value counts only while the box is empty, and the final submit uses just those", () => {
  expect(filledOrSaved("", false, "6789")).toBe(true);
  expect(filledOrSaved("12", false, "6789")).toBe(false);
  expect(filledOrSaved("", false, undefined)).toBe(false);
  const empty = { ssn_full: "", itin: "", bank_routing_number: "", bank_account_number: "1234567", tax_ein: "", tax_classification: "individual", citizenship_status: "us_citizen" };
  expect(savedToUse(empty, { ssn: "6789", itin: "0000", routing: "0021", account: "4567", ein: "1111" }, { dd: "t", ica: "t" })).toEqual(["ssn", "routing", "dd", "ica"]);
  expect(savedToUse({ ...empty, citizenship_status: "non_us_citizen", immigration_status: "other" }, { ssn: "6789", itin: "0000" }, {})).toEqual(["itin"]);
});
test("saved label shows the time, and the date when it was another day", () => {
  const now = new Date("2026-12-11T20:00:00");
  expect(savedLabel("2026-12-11T14:14:00", "en", now)).toBe("Saved 2:14 PM");
  expect(savedLabel("2026-12-10T14:14:00", "en", now)).toBe("Saved Dec 10, 2:14 PM");
  expect(savedLabel("2026-12-11T14:14:00", "es", now).startsWith("Guardado")).toBe(true);
  expect(savedLabel(null, "en")).toBe("");
});
