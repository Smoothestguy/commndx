import { describe, it, expect } from "bun:test";
import { fitWithin, photoProblem, PHOTO_PICK_MAX, PHOTO_SEND_MAX } from "./photoAttach";

describe("photo attached to a text", () => {
  it("accepts jpg, png and heic up to 5 MB and nothing else", () => {
    expect(photoProblem({ size: 1000, type: "image/jpeg", name: "a.jpg" })).toBeNull();
    expect(photoProblem({ size: 1000, type: "image/png", name: "a.png" })).toBeNull();
    expect(photoProblem({ size: 1000, type: "", name: "IMG_1.HEIC" })).toBeNull();
    expect(photoProblem({ size: PHOTO_PICK_MAX, type: "image/jpeg", name: "a.jpg" })).toBeNull();
    expect(photoProblem({ size: PHOTO_PICK_MAX + 1, type: "image/jpeg", name: "a.jpg" })).toMatch(/5 MB/);
    expect(photoProblem({ size: 1000, type: "application/pdf", name: "a.pdf" })).toBeTruthy();
    expect(photoProblem({ size: 1000, type: "video/mp4", name: "a.mp4" })).toBeTruthy();
  });
  it("is sent under 1 MB and never enlarged", () => {
    expect(PHOTO_SEND_MAX).toBe(1_000_000);
    expect(fitWithin(4032, 3024, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(fitWithin(800, 600, 1600)).toEqual({ w: 800, h: 600 });
  });
});
