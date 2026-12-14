import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { normalizeAnswer, parseAnswer } from "../../supabase/functions/verify-document/parse.ts";
import { UPLOAD_WORDS, aiProblems, savedResultText, uploadFailedText, uploadedText, usableAnswer, verifiedText } from "./idPhotoCheck";

const full = {
  verified: true, documentType: "ssn_card", confidence: "high", extracted_ssn_last4: "1234", extracted_name: "Sample Person", ssn_matches: true,
  readable: { name: true, number: true }, photo: { glare: false, blurry: false, cut_off: false, too_far: false, too_dark: false },
  issues: [], message: "Looks fine.",
};
const pretty = JSON.stringify(full, null, 2);

describe("reading the automatic check's answer", () => {
  it("reads plain JSON, a code fence, and JSON with words around it", () => {
    expect(parseAnswer(pretty)).toEqual(full);
    expect(parseAnswer("```json\n" + pretty + "\n```")).toEqual(full);
    expect(parseAnswer("```\n" + pretty)).toEqual(full);
    expect(parseAnswer("Here is the result:\n" + pretty + "\nLet me know if you need more.")).toEqual(full);
    expect(parseAnswer(pretty.replace('"message": "Looks fine."', '"message": "Looks fine.",'))).toEqual(full);
  });
  it("keeps the complete fields of an answer cut off before the end", () => {
    const cut = pretty.slice(0, pretty.indexOf('"message"') + 14);
    const got = parseAnswer(cut);
    expect(got.verified).toBe(true);
    expect(got.readable).toEqual({ name: true, number: true });
    expect(got.photo.glare).toBe(false);
    const inIssues = pretty.replace('"issues": []', '"issues": ["The card "looks" odd"').slice(0, -30);
    expect(parseAnswer(inIssues).readable).toEqual({ name: true, number: true });
  });
  it("keeps the fields before a damaged part of a complete answer", () => {
    const damaged = pretty.replace('"Looks fine."', '"The card says "VALID FOR WORK" on it."');
    const got = normalizeAnswer(parseAnswer(damaged), "ssn_card", "1234");
    expect(got.verified).toBe(true);
    expect(got.readable).toEqual({ name: true, number: true });
  });
  it("gives nothing for text that holds no answer", () => {
    for (const bad of [undefined, null, "", "I cannot help with that.", "{", "[1,2]", "{ not json", 42]) expect(parseAnswer(bad)).toBeNull();
    expect(normalizeAnswer(null, "ssn_card")).toBeNull();
    expect(normalizeAnswer({}, "ssn_card")).toBeNull();
    expect(normalizeAnswer({ message: "hello" }, "government_id")).toBeNull();
  });
  it("tolerates missing fields", () => {
    const got = normalizeAnswer({ documentType: "government_id", readable: { name: true, id_number: false } }, "government_id");
    expect(got).toMatchObject({ verified: false, documentType: "government_id", confidence: "low", issues: [], readable: { name: true, id_number: false } });
    expect(normalizeAnswer({ documentType: "ssn_card", readable: { name: true, number: true } }, "ssn_card").verified).toBe(true);
    expect(normalizeAnswer({ verified: true }, "ssn_card")).toMatchObject({ verified: true, documentType: "unknown" });
    expect(normalizeAnswer({ ...full, extracted_ssn_last4: "123-45-6789", issues: "none", photo: null }, "ssn_card").extracted_ssn_last4).toBeUndefined();
  });
  it("still refuses a card whose number does not match", () => {
    const got = normalizeAnswer({ ...full, ssn_matches: false }, "ssn_card", "9999");
    expect(got.verified).toBe(false);
    expect(got.issues).toContain("SSN on card does not match entered SSN");
  });
  it("asks once more, then answers 'unavailable' without any technical message", () => {
    const fn = readFileSync("supabase/functions/verify-document/index.ts", "utf8");
    expect(fn).toContain("attempt <= 2 && !result");
    expect(fn).toContain("JSON.stringify({ unavailable: true })");
    expect(fn).not.toContain("Could not parse verification response");
    expect(fn).not.toContain("Unable to verify document");
  });
});

describe("an unreadable answer is the same as no answer (Not checked)", () => {
  it("for both documents", () => {
    expect(usableAnswer({ unavailable: true })).toBeNull();
    expect(usableAnswer(null)).toBeNull();
    expect(usableAnswer({ error: "x" })).toBeNull();
    // What the check used to send when it could not read its own answer.
    const old = { verified: false, documentType: "unknown", confidence: "low", issues: ["Could not parse verification response"], message: "Unable to verify document. Please try again with a clearer image." };
    expect(usableAnswer(old)).toBeNull();
    for (const type of ["ssn_card", "government_id"]) {
      const good = normalizeAnswer({ ...full, documentType: type }, type);
      expect(usableAnswer(good)).toBe(good);
      expect(aiProblems(good, type).reasons).toEqual([]);
    }
  });
  it("is wired into the upload box, which shows no free text from the check", () => {
    const src = readFileSync("src/components/personnel/registration/CategoryDocumentUpload.tsx", "utf8");
    expect(src).toContain("usableAnswer(response.data");
    expect(src).not.toContain("verification.message");
    expect(src).not.toContain("verification.issues");
    expect(src).not.toContain("answer.message");
    expect(src).not.toContain("verification unavailable");
  });
});

describe("the upload box follows the language switch", () => {
  it("has Spanish for every fixed word", () => {
    for (const [key, w] of Object.entries(UPLOAD_WORDS)) { expect(w.en.length > 0 && w.es.length > 0 && w.es !== w.en || key).toBe(true); }
  });
  it("words its messages in the chosen language", () => {
    expect(uploadedText("Social Security Card *", "en")).toBe("Social Security Card * uploaded successfully");
    expect(uploadedText("Social Security Card *", "es")).toBe("Documento subido correctamente");
    expect(verifiedText("Government ID", "es")).toBe("Documento verificado correctamente");
    expect(uploadFailedText("id.jpg", "es")).toBe("No se pudo subir id.jpg");
    expect(savedResultText({ verified: true, confidence: "high" }, "en").text).toBe("✓ Verified (high confidence)");
    expect(savedResultText({ verified: true, confidence: "high" }, "es").text).toBe("✓ Verificado (confianza alta)");
    expect(savedResultText({ verified: false, ssn_matches: false }, "es")).toEqual({ ok: false, text: "✗ El número de su tarjeta no coincide con el número de Seguro Social que escribió. Revise el número o suba la tarjeta correcta." });
    expect(savedResultText({ verified: false }, "es").text).toContain("No pudimos verificar este documento");
    expect(savedResultText({ verified: false }, "en").text).toContain("We couldn't verify this document");
  });
  it("leaves no English-only sentence in the upload box", () => {
    const src = readFileSync("src/components/personnel/registration/CategoryDocumentUpload.tsx", "utf8");
    expect(src.match(/toast\.(success|error)\((["`])/g)).toBeNull();
    for (const w of Object.values(UPLOAD_WORDS)) expect(src).not.toContain(w.en);
    expect(src).not.toContain("Verified (");
  });
});
