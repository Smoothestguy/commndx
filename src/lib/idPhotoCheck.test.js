import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import {
  CHECK_WORDS, PHOTO_THRESHOLDS, aiProblems, checkForSave, decide, deviceProblems, documentUsable, isUnclearPhoto,
  measurePixels, problemText, storedCheck,
} from "./idPhotoCheck";
import { FLAG_LABEL, reviewFlags, verificationLabel } from "./onboardingReview";

// A made-up "photo": a mid-grey table with a lighter card that has dark text lines on it.
function photo(w = 320, h = 240, edit = () => {}) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 95 + ((x * 7 + y * 13) % 9);
    const onCard = x > 40 && x < 280 && y > 40 && y < 200;
    if (onCard) v = 205;
    if (onCard && y % 12 < 3 && x > 60 && x < 260 && (x >> 2) % 3 !== 0) v = 30;
    const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  edit(px, w, h);
  return { px, w, h };
}
const fill = (x0, y0, x1, y1, v) => (px, w) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = v; } };
const blur = (px, w, h) => { // box blur, radius 8
  const src = px.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= h || xx >= w) continue; s += src[(yy * w + xx) * 4]; n++; }
    const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = s / n;
  }
};
const problems = (p) => deviceProblems(measurePixels(p.px, p.w, p.h));

describe("thresholds", () => {
  it("are the documented values", () => {
    expect(PHOTO_THRESHOLDS).toMatchObject({ analysisSize: 640, blurVariance: 20, darkMean: 55, glareLevel: 245, glareMinShare: 0.015, glareMaxShare: 0.4, aiTimeoutMs: 10000, maxAttempts: 3 });
  });
});

describe("on-device checks", () => {
  it("pass a normal sharp photo", () => expect(problems(photo())).toEqual([]));
  it("pass a card on a white background (white reaches the edge, so it is not glare)", () => {
    expect(problems(photo(320, 240, (px, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!(x > 40 && x < 280 && y > 40 && y < 200)) { const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = 255; } }))).toEqual([]);
  });
  it("find glare inside the photo and say where", () => {
    const p = photo(320, 240, fill(120, 80, 200, 140, 255));
    const m = measurePixels(p.px, p.w, p.h);
    expect(deviceProblems(m)).toEqual(["glare"]);
    expect(m.glare.x).toBeGreaterThan(0.3); expect(m.glare.x + m.glare.w).toBeLessThan(0.7);
    expect(m.glare.y).toBeGreaterThan(0.25); expect(m.glare.y + m.glare.h).toBeLessThan(0.65);
  });
  it("ignore a tiny highlight", () => expect(problems(photo(320, 240, fill(150, 100, 162, 110, 255)))).toEqual([]));
  it("find a blurry photo", () => expect(problems(photo(320, 240, blur))).toEqual(["blurry"]));
  it("report a dark photo only as dark", () => {
    expect(problems(photo(320, 240, (px) => { for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = px[i] * 0.15; }))).toEqual(["too_dark"]);
  });
  it("never block when the photo could not be measured", () => expect(deviceProblems(null)).toEqual([]));
});

describe("automatic check answer", () => {
  const ok = { verified: true, documentType: "government_id", confidence: "high", readable: { name: true, date_of_birth: true, id_number: true, expiration_date: true }, photo: {} };
  it("passes a readable ID", () => expect(aiProblems(ok, "government_id").reasons).toEqual([]));
  it("lists unreadable fields and the cause", () => {
    const r = aiProblems({ ...ok, verified: false, readable: { ...ok.readable, id_number: false, expiration_date: false }, photo: { glare: true, blurry: false } }, "government_id");
    expect(r.reasons).toEqual(["unreadable", "glare"]);
    expect(r.unreadable).toEqual(["id_number", "expiration_date"]);
  });
  it("spots the other card in the wrong place", () => {
    expect(aiProblems({ ...ok, documentType: "ssn_card" }, "government_id")).toEqual({ reasons: ["wrong_document"], unreadable: [], seen: "ssn_card" });
    expect(aiProblems({ verified: false, documentType: "government_id", readable: { name: true, number: false } }, "ssn_card").reasons).toEqual(["wrong_document"]);
    expect(aiProblems({ verified: false, documentType: "other", readable: {} }, "ssn_card").reasons).toEqual(["wrong_document"]);
  });
  it("treats 'something else' with unreadable fields as an unreadable card", () => {
    expect(aiProblems({ verified: false, documentType: "other", readable: { name: false }, photo: { glare: true } }, "government_id").reasons).toEqual(["unreadable", "glare"]);
  });
  it("keeps an SSN number mismatch from blocking, as before", () => {
    expect(aiProblems({ verified: false, documentType: "ssn_card", readable: { name: true, number: true } }, "ssn_card").reasons).toEqual([]);
  });
  it("does not accept an ID the check refuses", () => expect(aiProblems({ ...ok, verified: false }, "government_id").reasons).toEqual(["not_accepted"]));
});

describe("retake rule", () => {
  it("passes a good photo", () => expect(decide([], 0)).toBe("pass"));
  it("makes the worker retake on the first and second failed photo", () => {
    expect(decide(["glare"], 0)).toBe("retake");
    expect(decide(["blurry"], 1)).toBe("retake");
  });
  it("lets the worker continue from the third failed photo", () => {
    expect(decide(["glare"], 2)).toBe("retake_or_continue");
    expect(decide(["unreadable"], 5)).toBe("retake_or_continue");
  });
});

describe("messages", () => {
  const en = (r, c) => problemText(r, "en", "government_id", c);
  const es = (r, c) => problemText(r, "es", "government_id", c);
  it("glare", () => {
    expect(en("glare")).toBe("Light is shining on your ID. Turn off the flash and tilt the card slightly.");
    expect(es("glare")).toBe("Hay reflejo en su ID. Apague el flash e incline la tarjeta un poco.");
  });
  it("blurry", () => {
    expect(en("blurry")).toBe("Photo is blurry. Hold the phone steady and tap the card on screen to focus.");
    expect(es("blurry")).toBe("La foto está borrosa. Mantenga el teléfono quieto y toque la tarjeta en la pantalla para enfocar.");
  });
  it("cut off", () => {
    expect(en("cut_off")).toBe("Part of your ID is missing. Fit all 4 corners in the photo.");
    expect(es("cut_off")).toBe("Falta parte de su ID. Ponga las 4 esquinas en la foto.");
  });
  it("too far", () => {
    expect(en("too_far")).toBe("Move closer. The card should fill the photo.");
    expect(es("too_far")).toBe("Acérquese. La tarjeta debe llenar la foto.");
  });
  it("too dark", () => {
    expect(en("too_dark")).toBe("Too dark. Move to a brighter spot, without flash.");
    expect(es("too_dark")).toBe("Muy oscuro. Muévase a un lugar con más luz, sin flash.");
  });
  it("unreadable fields", () => {
    expect(en("unreadable", { unreadable: ["id_number", "expiration_date"] })).toBe("We can't read your ID number and expiration date. Retake it so they're clear.");
    expect(es("unreadable", { unreadable: ["id_number", "expiration_date"] })).toBe("No podemos leer su número de ID y fecha de vencimiento. Tome la foto otra vez.");
    expect(en("unreadable", { unreadable: ["date_of_birth"] })).toBe("We can't read your date of birth. Retake it so it's clear.");
    expect(es("unreadable", { unreadable: ["name", "date_of_birth", "id_number"] })).toBe("No podemos leer su nombre, fecha de nacimiento y número de ID. Tome la foto otra vez.");
  });
  it("wrong document", () => {
    expect(en("wrong_document", { seen: "ssn_card" })).toBe("This looks like a Social Security card. Please upload your ID here.");
    expect(es("wrong_document", { seen: "ssn_card" })).toBe("Esto parece una tarjeta de Seguro Social. Suba su ID aquí.");
    expect(problemText("wrong_document", "en", "ssn_card", { seen: "government_id" })).toBe("This looks like an ID. Please upload your Social Security card here.");
    expect(problemText("wrong_document", "es", "ssn_card", { seen: "other" })).toBe("Esto parece un documento diferente. Suba su tarjeta de Seguro Social aquí.");
  });
  it("every label has both languages", () => {
    for (const w of Object.values(CHECK_WORDS)) { expect(w.en.length).toBeGreaterThan(0); expect(w.es.length).toBeGreaterThan(0); }
  });
});

describe("what is saved with the document", () => {
  it("keeps only the status, reasons, unreadable fields, attempts and confidence", () => {
    const c = storedCheck("unclear", 3, { reasons: ["unreadable", "glare"], unreadable: ["id_number"], seen: "government_id", extracted_name: "X" }, "low");
    expect(c).toEqual({ status: "unclear", reasons: ["unreadable", "glare"], unreadable: ["id_number"], attempts: 3, confidence: "low" });
  });
  it("a passed photo carries no reasons", () => expect(storedCheck("passed", 1, { reasons: ["glare"] }, "high")).toEqual({ status: "passed", reasons: [], unreadable: [], attempts: 1, confidence: "high" }));
  it("is taken from the uploaded document without names or numbers", () => {
    const doc = { verification: { verified: false, extracted_name: "Jane Doe", extracted_ssn_last4: "1234", confidence: "low", check: storedCheck("unclear", 3, { reasons: ["blurry"] }) } };
    const sent = checkForSave(doc);
    expect(sent).toEqual({ status: "unclear", reasons: ["blurry"], unreadable: [], attempts: 3, confidence: "low" });
    expect(JSON.stringify(sent)).not.toMatch(/Jane|1234/);
    expect(checkForSave({ verification: { check: storedCheck("not_checked", 0) } }).status).toBe("not_checked");
    expect(checkForSave({})).toBeNull();
  });
  it("lets the worker continue with a passed, unclear-after-three or not-checked document, never a refused one", () => {
    expect(documentUsable({})).toBe(true);
    expect(documentUsable({ verification: { verified: true, check: storedCheck("passed", 0) } })).toBe(true);
    expect(documentUsable({ verification: { verified: false, check: storedCheck("unclear", 3, { reasons: ["glare"] }) } })).toBe(true);
    expect(documentUsable({ verification: { verified: false, check: storedCheck("not_checked", 0) } })).toBe(true);
    expect(documentUsable({ verification: { verified: false } })).toBe(false);
  });
});

describe("staff view", () => {
  const person = { id_document_url: null, w9_signed_at: "x", bank_account_last4: "1234", direct_deposit_signed_at: null };
  it("flags an unclear photo in Onboarding Review", () => {
    const docs = [{ document_type: "government_id", ai_verified: false, ai_verification_result: { status: "unclear" } }, { document_type: "ssn_card", ai_verified: true, ai_verification_result: { status: "passed" } }];
    expect(reviewFlags(person, docs, [])).toEqual(["unclear_photo"]);
    expect(FLAG_LABEL.unclear_photo).toBe("Unclear photo");
    expect(verificationLabel({ ai_verified: false, ai_verification_confidence: "low", ai_verification_result: { status: "unclear" } })).toBe("Unclear photo");
  });
  it("shows a not-checked document as not checked", () => {
    expect(isUnclearPhoto({ ai_verification_result: { status: "not_checked" } })).toBe(false);
    expect(verificationLabel({ ai_verified: null, ai_verification_confidence: null, ai_verification_result: { status: "not_checked" } })).toBe("Not checked");
  });
});

describe("wiring", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  it("the completion call sends the check and the database stores only allow-listed words", () => {
    expect(read("../integrations/supabase/hooks/usePersonnelOnboarding.ts")).toContain("check: checkForSave(doc)");
    const sql = read("../../drizzle/migrations/0208_onboarding_documents_save_photo_check.sql");
    expect(sql).toContain("ai_verification_result");
    expect(sql).toContain("WHERE r IN ('glare', 'blurry', 'cut_off', 'too_far', 'too_dark', 'unreadable', 'wrong_document', 'not_accepted')");
    expect(sql).not.toMatch(/extracted_/);
  });
  it("the automatic check never logs what it read", () => {
    const fn = read("../../supabase/functions/verify-document/index.ts");
    expect(fn).not.toContain("console.log('AI response content");
    expect(fn).not.toContain("console.log('Verification result:', result)");
  });
  it("the profile documents list shows the flag", () => expect(read("../components/personnel/PersonnelDocumentsList.tsx")).toContain("isUnclearPhoto(doc)"));
});
