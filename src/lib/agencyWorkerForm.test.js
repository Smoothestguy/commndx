import { locationGate, locationRequired } from "../../supabase/functions/_shared/arrival";
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { BIOMETRIC_CONSENT_VERSION, FLOW_TEXT } from "./applyFlow";
import { CONDITIONAL, EMAIL_CONSENT_VERSION, EMPLOYER_ACK_VERSION, FORM_TEXT, LOCATION_VERSION, OPTIONAL, REQUIRED, REQUIRED_WHEN, STEPS, TEXT_CONSENT_VERSION, basicsProblems, emailConsent, employerAcceptance, finePrint, finishProblems, firstOpenStep, formFinished, locationQuestion, textConsent } from "./agencyWorkerForm";

const full = { first_name: "Ana", last_name: "Lopez", email: null, zip: null, shirt_size: null, boot_size: null, phone_last4: "1234", has_photo: true, employer_ack: false, location: null, text_consent: false, completed_at: null, asks: { gear: false, certs: false } };
const basics = { first_name: "Ana", last_name: "Lopez", em_name: "Luis Lopez", em_phone: "(555) 010-0199", email: "", zip: "", shirt_size: "", boot_size: "" };

describe("agency worker form", () => {
  test("the employer acceptance is the owner's wording in both languages, with a version", () => {
    expect(employerAcceptance("en", "DOM SOLUTIONS")).toBe("I understand I am employed by DOM SOLUTIONS, not Fairfield Response Group, and am contracted to work on Fairfield Response Group projects.");
    expect(employerAcceptance("es", "DOM SOLUTIONS")).toBe("Entiendo que soy empleado de DOM SOLUTIONS, no de Fairfield Response Group, y que estoy contratado para trabajar en proyectos de Fairfield Response Group.");
    expect(EMPLOYER_ACK_VERSION).toBe("agency-employer-v1-2026-12");
    expect(finePrint("en")).toBe("Contracted by Fairfield Response Group");
    expect(finePrint("es")).toBe("Contratado por Fairfield Response Group");
  });
  test("the location question is the owner's neutral wording, with a version", () => {
    expect(locationQuestion("en")).toBe("Allow location check-in for mobilization and arrival?");
    expect(locationQuestion("es")).toBe("¿Permitir registro de ubicación para movilización y llegada?");
    expect(LOCATION_VERSION).toBe("agency-mobe-v1-2026-12");
  });
  test("only the owner's short list is required, in three short steps", () => {
    expect([...REQUIRED]).toEqual(["legal name", "mobile", "face photo with its own biometric consent", "emergency contact", "location check-in allowed", "project text consent", "employer acceptance"]);
    expect([...REQUIRED_WHEN]).toEqual(["project email consent (when an email is given)"]);
    expect([...CONDITIONAL]).toEqual(["shirt size", "boot size", "certifications"]);
    expect([...OPTIONAL]).toEqual(["home zip", "email"]);
    expect(STEPS.length).toBe(3);
  });
  test("it never asks for tax, bank, work-eligibility or pay details, nor sex, languages, a photo ID or site rules", () => {
    const wording = JSON.stringify([REQUIRED, CONDITIONAL, OPTIONAL, FORM_TEXT, Object.keys(full), Object.keys(basics)]).toLowerCase();
    for (const banned of ["ssn", "social security", "seguro social", "tax id", "itin", "w-?9", "w-?4", "direct deposit", "depósito", "bank", "banco", "routing", "i-9", "handbook", "pay", "pago", "paid", "compensation", "compensación", "pay rate", "tarifa de pago",
      "sex", "sexo", "gender", "languages?", "idiomas?", "passport", "pasaporte", "license", "licencia", "site terms", "reglas del sitio"])
      expect([banned, new RegExp(`(^|[^a-z])${banned}([^a-z]|$)`).test(wording)]).toEqual([banned, false]);
  });
  test("form wording keeps Fairfield out of the body", () => {
    for (const lang of ["en", "es"]) expect(JSON.stringify([FORM_TEXT[lang], locationQuestion(lang)]).includes("Fairfield")).toBe(false);
  });
  test("the photo is the biometric face photo with the applicants' separate consent, not part of the employer acceptance", () => {
    const step = readFileSync("src/components/profile/AgencyWorkerForm.tsx", "utf8");
    expect(step).toContain("<BiometricPhotoStep");
    expect(step).toContain("biometric_consent: true");
    expect(BIOMETRIC_CONSENT_VERSION).toBe("bio-v1-2026-12");
    for (const lang of ["en", "es"]) {
      expect(FLOW_TEXT[lang].bioConsent).toContain("Fairfield Response Group");
      expect(employerAcceptance(lang, "DOM SOLUTIONS").toLowerCase()).not.toMatch(/biom|foto|photo|face|cara/);
      expect(FORM_TEXT[lang].photoNote).toMatch(lang === "en" ? /check-in, arrival and the kiosk/ : /el registro, la llegada y el quiosco/);
    }
  });
  test("agency screens never read a face photo or biometric data", () => {
    const files = [...["pages/agency-portal", "components/agency-portal"].flatMap((d) => readdirSync(`src/${d}`).map((f) => `src/${d}/${f}`)), "src/hooks/useAgencyPortal.ts", "src/lib/agencyPortal.ts"];
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) expect([f, /photo_url|photoUrl|biometric|face.?match|createSignedUrl|application-files|personnel-photos/i.test(readFileSync(f, "utf8"))]).toEqual([f, false]);
  });
  test("text consent is for project messages only", () => {
    expect(textConsent("en")).toBe("I agree to receive project text messages (site details, schedule, check-in and safety notices) from Fairfield Response Group at this number. Msg & data rates may apply. Reply STOP to opt out.");
    expect(textConsent("es")).toContain("mensajes de texto del proyecto (detalles del sitio, horario, registro de llegada y avisos de seguridad) de Fairfield Response Group en este número");
    expect(textConsent("es")).toContain("STOP");
    for (const lang of ["en", "es"]) expect(emailConsent(lang)).toContain(lang === "en" ? "(site details, schedule, check-in and safety notices) from Fairfield Response Group at the email on file" : "(detalles del sitio, horario, registro de llegada y avisos de seguridad) de Fairfield Response Group en el correo electrónico registrado");
    expect([TEXT_CONSENT_VERSION, EMAIL_CONSENT_VERSION]).toEqual(["agency-project-text-v1-2026-12", "agency-project-email-v1-2026-12"]);
    expect(FORM_TEXT.en.scope).toBe("Project messages only. No job offers, recruiting or marketing messages, ever.");
    expect(FORM_TEXT.es.scope).toContain("Nunca ofertas de trabajo, reclutamiento ni publicidad");
    for (const lang of ["en", "es"]) expect([textConsent(lang), emailConsent(lang)].join(" ").toLowerCase()).not.toMatch(/job alert|opening|vacante|marketing|oferta/);
  });
  test("both consents are required: text always, email only when an email is given", () => {
    const ok = { location: true, text: true, email: true, ack: true };
    expect(finishProblems(ok, true)).toEqual([]);
    expect(finishProblems({ ...ok, email: false }, false)).toEqual([]);
    expect(finishProblems({ ...ok, email: false }, true)).toEqual(["email"]);
    expect(finishProblems({ ...ok, text: false }, false)).toEqual(["text"]);
    expect(finishProblems({ location: null, text: false, email: false, ack: false }, true)).toEqual(["location", "text", "email", "ack"]);
  });
  test("location check-in is required: only Allow finishes, there is no Don't allow, and an old no is asked again", () => {
    const ok = { location: true, text: true, email: true, ack: true };
    expect(finishProblems({ ...ok, location: false }, false)).toEqual(["location"]);
    expect(finishProblems({ ...ok, location: null }, false)).toEqual(["location"]);
    for (const lang of ["en", "es"]) { expect(FORM_TEXT[lang].deny).toBeUndefined(); expect(JSON.stringify(FORM_TEXT[lang])).not.toMatch(/Don't allow|No permitir|pay|pago|\$/i); }
    expect(formFinished({ ...full, completed_at: "2026-12-12T00:00:00Z", location: true })).toBe(true);
    expect(formFinished({ ...full, completed_at: "2026-12-12T00:00:00Z", location: null })).toBe(false);
    const sql = readFileSync("drizzle/migrations/0199_agency_location_checkin_required.sql", "utf8");
    expect(sql).toContain("IF v_loc IS NOT TRUE THEN v_missing := array_append(v_missing, 'location')");
    expect(sql).toContain("'location', CASE WHEN o.location_consent THEN true END");
    expect(locationGate(true, false, true)).toBe("location_answer_required");
    expect(locationGate(true, true, false)).toBe("location_required");
    expect(locationGate(true, true, true)).toBe(null);
    expect(locationGate(false, false, false)).toBe(null); // our own direct hires stay optional
    expect([locationRequired("agency"), locationRequired("contract"), locationRequired("customer"), locationRequired(null)]).toEqual([true, false, false, false]);
  });
  test("the first step needs legal name and an emergency contact; email and ZIP are optional", () => {
    expect(basicsProblems(basics, false)).toEqual([]);
    expect(basicsProblems({ ...basics, email: "ana@example.com", zip: "33401" }, false)).toEqual([]);
    expect(basicsProblems({ first_name: "", last_name: "L0pez", em_name: "L", em_phone: "555", email: "ana@", zip: "3340", shirt_size: "", boot_size: "" }, false)).toEqual(["first_name", "last_name", "em_name", "em_phone", "email", "zip"]);
  });
  test("sizes are asked only when Fairfield issues gear", () => {
    expect(basicsProblems(basics, true)).toEqual(["shirt_size", "boot_size"]);
    expect(basicsProblems({ ...basics, shirt_size: "M", boot_size: "9" }, true)).toEqual([]);
    expect(firstOpenStep(full, { emergency: { name: "x" } })).toBe("finish");
    expect(firstOpenStep({ ...full, asks: { gear: true, certs: false } }, { emergency: { name: "x" } })).toBe("you");
  });
  test("a returning worker lands on the first unfinished step; certifications never block", () => {
    expect(firstOpenStep({ ...full, last_name: null }, { emergency: { name: "x" } })).toBe("you");
    expect(firstOpenStep(full, { emergency: null })).toBe("you");
    expect(firstOpenStep({ ...full, has_photo: false }, { emergency: { name: "x" } })).toBe("photo");
    expect(firstOpenStep({ ...full, asks: { gear: false, certs: true } }, { emergency: { name: "x" } })).toBe("finish");
  });
});

describe("required location on the arrival link", () => {
  test("the help has iPhone and Android steps in both languages, a text-the-office link, and never mentions pay", async () => {
    const help = readFileSync("src/components/checkin/LocationHelp.tsx", "utf8");
    for (const w of ["iPhone", "Android", "Text the office", "Envíe un mensaje a la oficina", "<CompanyTextLink />"]) expect([w, help.includes(w)]).toEqual([w, true]);
    expect(help).not.toMatch(/\bpay\b|paid|pago|compens/i);
    const server = readFileSync("supabase/functions/assignment-confirm/arrival.ts", "utf8");
    expect(server.match(/locationGate\(mustLocate/g)?.length).toBe(2); // Start route and I've arrived
    expect(server).toContain("arrival_allow_location");
  });
});
