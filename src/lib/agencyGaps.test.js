import { describe, expect, test } from "bun:test";
import { MISSING_PHOTO, agencyFormLabel, agencyProfileMarker, badgeBlock, hasRealPhoto } from "./agencyGaps";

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
});
