import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { AGREEMENT_TEXT, bioConsentRequired, detailsMissing, detailsShown, firstUnagreed, termsLine } from "./agreements";
import { PROFILE_TEXT } from "./profileGaps";

const gaps = [
  { gap: "biometric_consent", level: "required" }, { gap: "terms", level: "required" }, { gap: "sex", level: "optional" }, { gap: "shirt_size", level: "optional" },
  { gap: "boot_size", level: "optional" }, { gap: "sms_consent", level: "optional" }, { gap: "availability", level: "recommended" },
];

describe("A few details card (owner Dec 12 2026)", () => {
  it("asks shirt size only: no boot size, pants or safety gear on this page", () => {
    expect(detailsShown(gaps).map((g) => g.gap)).toEqual(["biometric_consent", "terms", "sex", "shirt_size", "sms_consent"]);
    const card = readFileSync("src/components/checkin/AssignmentDetailsCard.tsx", "utf8");
    expect(card).not.toMatch(/pants_waist|pants_length|own_ppe|PPE_ITEMS|BOOT_SIZES/);
  });
  it("the label is Gender / Género, with the same two answers", () => {
    expect([PROFILE_TEXT.en.sex, PROFILE_TEXT.en.male, PROFILE_TEXT.en.female]).toEqual(["Gender", "Male", "Female"]);
    expect(PROFILE_TEXT.es.sex).toBe("Género");
  });
  it("Save and continue waits for the details and the photo consent; the Terms never block because the tap is the acceptance", () => {
    expect(detailsMissing(gaps, {})).toEqual(["sex", "shirt_size", "biometric_consent"]);
    expect(detailsMissing(gaps, { gender: "male", shirt_size: "L", biometric_consent: true })).toEqual([]);
  });
  it("the Terms are one small line above the button, and the tap records the acceptance", () => {
    const en = termsLine("en", "Save and continue"), es = termsLine("es", "Guardar y continuar");
    expect(en.pre + en.terms + en.and + en.privacy + en.end).toBe("By tapping Save and continue, you agree to the Terms of Service and Privacy Policy.");
    expect(es.pre + es.terms + es.and + es.privacy + es.end).toBe("Al tocar Guardar y continuar, aceptas los Términos de servicio y la Política de privacidad.");
    const card = readFileSync("src/components/checkin/AssignmentDetailsCard.tsx", "utf8");
    expect(card).toContain('has("terms") ? { ...patch, terms: true } : patch');
    expect(card).toContain('{has("terms") && <TermsLine lang={lang} action={t.save} />}');
    expect(card).not.toContain('key: "terms"');
    const form = readFileSync("src/components/profile/AgencyWorkerForm.tsx", "utf8");
    expect(form).toContain("await saveProfileGaps(auth, { terms: true, language: lang }); return submitAgencyForm(");
  });
  it("text messages stay optional and never block", () => {
    expect(detailsMissing([{ gap: "sms_consent", level: "optional" }], {})).toEqual([]);
  });
  it("the photo consent is required when a photo is on file or being taken, optional before that", () => {
    const noPhoto = [{ gap: "photo", level: "recommended" }];
    expect(bioConsentRequired(noPhoto, {})).toBe(false);
    expect(detailsMissing(noPhoto, {})).toEqual([]);
    expect(bioConsentRequired(noPhoto, { photo_url: "x" })).toBe(true);
    expect(bioConsentRequired([{ gap: "biometric_consent", level: "recommended" }], {})).toBe(true);
    expect(detailsMissing([{ gap: "photo", level: "required" }], {})).toEqual(["photo", "biometric_consent"]);
  });
  it("the first unticked required row is the one pointed at; optional rows never are", () => {
    const rows = [{ key: "bio", required: true, checked: false }, { key: "sms", checked: false }];
    expect(firstUnagreed(rows)).toBe("bio");
    expect(firstUnagreed([{ key: "sms", checked: false }])).toBe(null);
  });
  it("without the Terms there is no check-in: the server refuses and the page holds the check-in card", () => {
    const fn = readFileSync("supabase/functions/assignment-confirm/index.ts", "utf8");
    expect(fn).toContain("x.gap === 'terms')) return json({ error: 'terms_required' }, 409)");
    const page = readFileSync("src/pages/AssignmentConfirm.tsx", "utf8");
    expect(page).toContain('!holdCheckin && <CheckinCards');
  });
  it("quiet rows: no Required tag, no asterisk, no Agree to all, 16px boxes with a 44px tap height, 12px muted text", () => {
    expect(Object.keys(AGREEMENT_TEXT.es)).toEqual(Object.keys(AGREEMENT_TEXT.en));
    expect(Object.keys(AGREEMENT_TEXT.en)).not.toContain("required");
    expect(Object.keys(AGREEMENT_TEXT.en)).not.toContain("all");
    const box = readFileSync("src/components/profile/Agreements.tsx", "utf8");
    expect(box).not.toMatch(/t\.required|t\.all|agree-all|rounded-lg border|\{" ?\*"\}|> ?\*</);
    expect(box).toContain("h-4 w-4 shrink-0");
    expect(box).toContain("min-h-11");
    expect(box).toMatch(/items-center text-xs/);
    const form = readFileSync("src/components/profile/AgencyWorkerForm.tsx", "utf8");
    expect(form.indexOf('key: "ack"')).toBeGreaterThan(form.indexOf('key: "text"'));
    expect(form).not.toContain("onAll");
  });
});
