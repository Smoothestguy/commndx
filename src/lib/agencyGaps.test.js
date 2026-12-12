import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { MISSING_PHOTO, NEEDS_FACE_CONSENT, agencyFormLabel, agencyProfileMarker, badgeBlock, hasRealPhoto, needsFaceConsent } from "./agencyGaps";

describe("agency worker markers on staff screens", () => {
  test("the only marker is 'Missing: photo'", () => {
    expect(MISSING_PHOTO).toBe("Missing: photo");
    expect(agencyProfileMarker(null)).toBe("Missing: photo");
    expect(agencyProfileMarker("")).toBe("Missing: photo");
    expect(agencyProfileMarker("personnel/abc/photo.jpg")).toBe("");
  });
  test("an initials avatar is not a photo", () => {
    expect(hasRealPhoto("https://ui-avatars.com/api/?name=A+B")).toBe(false);
    expect(agencyProfileMarker("https://ui-avatars.com/api/?name=A+B")).toBe("Missing: photo");
  });
  test("agency form status reads complete or incomplete", () => {
    expect(agencyFormLabel(true)).toBe("Agency form: complete");
    expect(agencyFormLabel(false)).toBe("Agency form: incomplete");
  });
  test("a missing photo blocks badge printing for agency workers only", () => {
    expect(badgeBlock({ agency: true, photoUrl: null })).toBe("Missing: photo");
    expect(badgeBlock({ agency: true, photoUrl: "personnel/abc/photo.jpg" })).toBe(null);
    expect(badgeBlock({ agency: false, photoUrl: null })).toBe(null);
  });
  test("a photo without the face-photo consent is flagged for agency workers and still prints on the badge", () => {
    expect(NEEDS_FACE_CONSENT).toBe("Needs face-photo consent");
    expect(needsFaceConsent({ agency: true, photoUrl: "personnel/abc/photo.jpg", consentAt: null })).toBe(true);
    expect(needsFaceConsent({ agency: true, photoUrl: "personnel/abc/photo.jpg", consentAt: "2026-12-12T00:00:00Z" })).toBe(false);
    expect(needsFaceConsent({ agency: true, photoUrl: null, consentAt: null })).toBe(false);
    expect(needsFaceConsent({ agency: false, photoUrl: "personnel/abc/photo.jpg", consentAt: null })).toBe(false);
    expect(badgeBlock({ agency: true, photoUrl: "personnel/abc/photo.jpg" })).toBe(null);
  });
  test("that photo is never shown to identify the person at the kiosk, and their links ask for the consent", () => {
    const dir = "drizzle/migrations";
    const sql = readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith("agency_face_photo_consent_flag.sql"))}`, "utf8");
    expect(sql).toContain("'Needs face-photo consent'");
    expect(sql).toContain("'photo_needs_consent', public._needs_face_consent(p.id)");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\._needs_face_consent\(uuid\) FROM PUBLIC, anon, authenticated/);
    expect(readFileSync("supabase/functions/kiosk-signature/index.ts", "utf8")).toMatch(/_needs_face_consent[^;]*;if\(ce\|\|noConsent\)return json\(\{photo_url:null\}\)/);
    expect(readFileSync("supabase/functions/assignment-confirm/arrival.ts", "utf8")).toContain("arrival_face_consent");
    for (const file of ["src/pages/agency-portal/AgencyTeam.tsx", "src/components/vendors/AgencyTab.tsx", "src/hooks/useSiteRoster.ts", "src/components/profile/ProfileGapsBadge.tsx"]) expect(readFileSync(file, "utf8")).toContain("NEEDS_FACE_CONSENT");
  });
});
