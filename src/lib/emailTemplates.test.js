import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  EMAIL_DEFS, EMAIL_KEYS, ONBOARDING_FORM_STEPS, contentFor, haveReadyItems, lockedLines, renderEmail, sampleExtras, sampleVars, validateContent,
} from "./emailTemplates";

const LINK = "https://fairfieldrg.com/onboard/abc";

describe("system emails", () => {
  test("every email renders in English and Spanish with the company text line and sign-off", () => {
    for (const key of EMAIL_KEYS) for (const lang of ["en", "es"]) {
      const r = renderEmail(key, lang, null, sampleVars(key, lang), sampleExtras(key, lang));
      expect(r.subject.length).toBeGreaterThan(5);
      expect(r.html).toContain('href="sms:+18555015395"');
      expect(r.text).toContain("(855) 501-5395");
      expect(r.text).toContain("Fairfield Response Group");
      expect(r.html).not.toContain("HR Team");
      expect(r.html + r.text + r.subject).not.toMatch(/\{[a-z_]+\}/);
      expect(r.html).not.toContain("281-748-3832");
      expect(validateContent(key, contentFor(key, lang, null))).toEqual([]);
    }
  });

  test("Spanish is Spanish, never mixed with the English wording", () => {
    const es = renderEmail("onboarding_link", "es", null, sampleVars("onboarding_link", "es"));
    expect(es.subject).toBe("Tu enlace de registro de Fairfield — acción necesaria");
    expect(es.text).toContain("Este enlace es válido por 21 días.");
    expect(es.text).toContain("¿Preguntas? Envíanos un mensaje de texto al (855) 501-5395");
    expect(es.text).not.toContain("Have these ready");
  });

  test("the onboarding link email keeps the 21-day line, the link and the code step", () => {
    const r = renderEmail("onboarding_link", "en", null, { first_name: "Sam", link: LINK });
    expect(r.text).toContain("This link is valid for 21 days.");
    expect(r.text).toContain(LINK);
    expect(r.html).toContain(`href="${LINK}"`);
    expect(r.text).toContain("6-digit code");
  });

  test("job details show when known and their lines are left out when not", () => {
    const known = renderEmail("onboarding_link", "en", null, { first_name: "Sam", link: LINK, project: "Flood", site: "Site 5", city_state: "Tampa, FL", position: "Laborer", report_date: "Mon, Jan 11, 2027" });
    for (const line of ["Project: Flood", "Site: Site 5", "Location: Tampa, FL", "Position: Laborer", "Report date: Mon, Jan 11, 2027"]) expect(known.text).toContain(line);
    const partial = renderEmail("onboarding_link", "en", null, { first_name: "Sam", link: LINK, site: "Site 5" });
    expect(partial.text).toContain("Site: Site 5");
    for (const label of ["Project:", "Location:", "Position:", "Report date:"]) expect(partial.text).not.toContain(label);
  });

  test("the have-ready list comes from the onboarding form's steps", () => {
    const form = readFileSync(new URL("../pages/PersonnelOnboarding.tsx", import.meta.url), "utf8");
    const steps = [...form.slice(form.indexOf("const STEPS = ["), form.indexOf("];", form.indexOf("const STEPS = ["))).matchAll(/id: (\d+), title: "([^"]+)"/g)].map((m) => ({ id: +m[1], title: m[2] }));
    expect(steps).toEqual(ONBOARDING_FORM_STEPS.map((s) => ({ id: s.id, title: s.title })));
    const r = renderEmail("onboarding_link", "en", null, { link: LINK });
    for (const item of haveReadyItems("en")) expect(r.text).toContain(`- ${item}`);
    expect(haveReadyItems("en").join(" ")).toMatch(/photo ID.*Social Security.*ITIN.*Bank.*W-9.*emergency contact/i);
    expect(haveReadyItems("es").length).toBe(haveReadyItems("en").length);
  });

  test("a save is refused when the link is missing, or the code for the code email", () => {
    for (const key of EMAIL_KEYS) {
      const c = contentFor(key, "en", null);
      const required = EMAIL_DEFS[key].required;
      if (!required) { expect(validateContent(key, { ...c, body: "Hello" })).toEqual([]); continue; }
      expect(validateContent(key, { ...c, body: c.body.replace(required, "") })).toContain(`The message must keep ${required}.`);
    }
    expect(validateContent("onboarding_link", { subject: "Hi", preheader: "", body: "{link} {salary}" })[0]).toContain("{salary}");
  });

  test("locked pieces are still sent when an edited message drops them", () => {
    const r = renderEmail("onboarding_link", "en", { subject_en: "Hi", preheader_en: "", body_en: "Hello {first_name}" }, { first_name: "Sam", link: LINK });
    expect(r.html).toContain(`href="${LINK}"`);
    expect(r.text).toContain("This link is valid for 21 days.");
    expect(r.text).toContain("Have these ready:");
    expect(r.text).toContain("You are getting this email because");
    expect(lockedLines("onboarding_link", "en").join(" ")).toContain("21 days");
  });

  test("the owner's wording replaces the default, and merge values cannot inject markup", () => {
    const r = renderEmail("onboarding_complete", "en", { subject_en: "Welcome {first_name}", preheader_en: "", body_en: "# Hello\n\nGlad to have you, {first_name}." }, { first_name: "<b>Sam</b>" });
    expect(r.subject).toBe("Welcome <b>Sam</b>");
    expect(r.html).toContain("Glad to have you, &lt;b&gt;Sam&lt;/b&gt;.");
    expect(r.html).not.toContain("<b>Sam</b>");
    expect(renderEmail("onboarding_complete", "es", null, {}).text).toContain("tu enlace para marcar llega por mensaje de texto");
  });

  test("a subject whose detail is unknown falls back instead of showing a gap", () => {
    expect(renderEmail("workforce_invite", "en", null, { link: LINK }).subject).toBe("New opening — Fairfield Response Group");
    expect(renderEmail("workforce_invite", "en", null, { link: LINK, title: "x", position: "Laborer" }).subject).toBe("New opening: Laborer — Fairfield Response Group");
  });
});
