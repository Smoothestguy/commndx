import { describe, expect, test } from "bun:test";
import { COLLECTED, FORM_TEXT, EMPLOYER_ACK_VERSION, basicsProblems, employerAcceptance, finePrint, firstOpenStep } from "./agencyWorkerForm";

const full = { first_name: "Ana", last_name: "Lopez", email: "ana@example.com", zip: "33401", gender: "female", shirt_size: "M", boot_size: "8", phone_last4: "1234", has_photo: true, employer_ack: false, site_terms: false, text_consent: false, completed_at: null };

describe("agency worker form", () => {
  test("the employer acceptance is the owner's wording in both languages, with a version", () => {
    expect(employerAcceptance("en", "DOM SOLUTIONS")).toBe("I understand I am employed by DOM SOLUTIONS, not Fairfield Response Group, and am contracted to work on Fairfield Response Group projects.");
    expect(employerAcceptance("es", "DOM SOLUTIONS")).toBe("Entiendo que soy empleado de DOM SOLUTIONS, no de Fairfield Response Group, y que estoy contratado para trabajar en proyectos de Fairfield Response Group.");
    expect(EMPLOYER_ACK_VERSION).toBe("agency-employer-v1-2026-12");
    expect(finePrint("en")).toBe("Contracted by Fairfield Response Group");
    expect(finePrint("es")).toBe("Contratado por Fairfield Response Group");
  });
  test("it never asks for tax, bank, work-eligibility or pay details", () => {
    const wording = JSON.stringify([COLLECTED, FORM_TEXT, Object.keys(full)]).toLowerCase();
    for (const banned of ["ssn", "social security", "seguro social", "tax id", "itin", "w-?9", "w-?4", "direct deposit", "depósito", "bank", "banco", "routing", "i-9", "handbook", "pay rate", "tarifa de pago"])
      expect(new RegExp(`(^|[^a-z])${banned}([^a-z]|$)`).test(wording)).toBe(false);
  });
  test("form wording keeps Fairfield out of the body", () => {
    for (const lang of ["en", "es"]) expect(JSON.stringify(FORM_TEXT[lang]).includes("Fairfield")).toBe(false);
  });
  test("text consent is for project messages only", () => {
    expect(FORM_TEXT.en.textHelp).toContain("No job offers or recruiting messages");
    expect(FORM_TEXT.es.textHelp).toContain("Sin ofertas de trabajo ni mensajes de reclutamiento");
  });
  test("the first step needs legal name, email, ZIP, sex and both sizes", () => {
    expect(basicsProblems({ first_name: "Ana", last_name: "Lopez", email: "ana@example.com", zip: "33401", gender: "female", shirt_size: "M", boot_size: "8" })).toEqual([]);
    expect(basicsProblems({ first_name: "", last_name: "L0pez", email: "ana@", zip: "3340", gender: "", shirt_size: "", boot_size: "" })).toEqual(["first_name", "last_name", "email", "zip", "gender", "shirt_size", "boot_size"]);
  });
  test("a returning worker lands on the first unfinished step; certifications and ID never block", () => {
    expect(firstOpenStep({ ...full, email: null }, null)).toBe("you");
    expect(firstOpenStep({ ...full, has_photo: false }, null)).toBe("photo");
    expect(firstOpenStep(full, { emergency: null, languages: ["English"] })).toBe("contact");
    expect(firstOpenStep(full, { emergency: { name: "x" }, languages: ["English"] })).toBe("confirm");
  });
});
