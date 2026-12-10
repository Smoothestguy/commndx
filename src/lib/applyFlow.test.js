import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ANSWER_LABELS, FLOW_TEXT, STANDARD_QUESTIONS, initialApplyLang, isStartDate, missingSpanishKeys, optionLabel, standardQuestion } from "./applyFlow";
import { isNoEmail, realEmail } from "./noEmail";

describe("apply flow language", () => {
  test("Spanish is complete: every English string has a Spanish one", () => {
    expect(missingSpanishKeys()).toEqual([]);
    expect(Object.keys(FLOW_TEXT.es.status).sort()).toEqual(Object.keys(FLOW_TEXT.en.status).sort());
    expect(Object.keys(FLOW_TEXT.es.codeReasons).sort()).toEqual(Object.keys(FLOW_TEXT.en.codeReasons).sort());
    for (const q of STANDARD_QUESTIONS) { expect(q.es.length).toBeGreaterThan(0); for (const o of q.options) expect(o.es.length).toBeGreaterThan(0); }
  });
  test("no side-by-side English / Spanish labels remain in the apply flow", () => {
    for (const k of Object.keys(FLOW_TEXT.en)) { const v = FLOW_TEXT.en[k]; if (typeof v === "string") expect(v).not.toMatch(/ \/ [A-ZÁÉÍÓÚ¿¡]/); }
    const page = readFileSync(new URL("../pages/PublicApplicationForm.tsx", import.meta.url), "utf8");
    expect(page).not.toMatch(/Continuar|Celular|Obligatorio|Ingresa|Empezar/);
  });
  test("language: saved choice wins, then the phone language, else English", () => {
    expect(initialApplyLang("es", "en-US")).toBe("es");
    expect(initialApplyLang("en", "es-MX")).toBe("en");
    expect(initialApplyLang(null, "es-MX")).toBe("es");
    expect(initialApplyLang("fr", "pt-BR")).toBe("en");
  });
});

describe("answers", () => {
  test("stored values stay English whatever the language shows", () => {
    const q = standardQuestion("shift_pref");
    expect(q.options.map((o) => o.value)).toEqual(["Day", "Night", "Either"]);
    expect(optionLabel(q, "Night", "es")).toBe("Noche");
    expect(optionLabel(standardQuestion("travel_ok"), "Depends on location", "en")).toBe("Depends");
    expect(optionLabel(q, "Something old", "es")).toBe("Something old");
  });
  test("answer keys scoring and Workforce read are unchanged, and the new ones exist", () => {
    const ids = STANDARD_QUESTIONS.map((q) => q.id);
    for (const k of ["available_start", "work_auth", "transportation", "travel_ok", "days_per_week", "shift_pref", "long_shifts_ok"]) expect(ids).toContain(k);
    expect(ids).not.toContain("prior_frg");
    expect(ANSWER_LABELS.prior_frg).toBe("Have you worked with Fairfield before?");
  });
  test("a start date is only a full YYYY-MM-DD", () => {
    expect(isStartDate("2026-12-20")).toBe(true);
    expect(isStartDate("Later")).toBe(false);
  });
});

describe("applying without an email", () => {
  test("the stand-in address counts as no email", () => {
    expect(isNoEmail("phone-5551234567@no-email.fairfieldrg.com")).toBe(true);
    expect(realEmail("phone-5551234567@no-email.fairfieldrg.com")).toBe("");
    expect(realEmail(" Juan@Gmail.com ")).toBe("Juan@Gmail.com");
    expect(isNoEmail(null)).toBe(true);
  });
});
