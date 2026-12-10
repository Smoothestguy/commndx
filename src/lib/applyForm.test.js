import { describe, expect, it } from "bun:test";
import { cleanName, normalizeEmail, normalizePhone, normalizeZip } from "./applyNormalize";
import { captureAttribution, sourceLabel, withSource } from "./applySource";

describe("apply form auto-normalisation", () => {
  it("accepts phones with formatting, +1, spaces and dashes (10 or 11 digits)", () => {
    expect(normalizePhone("+1 (555) 123-4567")).toBe("5551234567");
    expect(normalizePhone("1 555 123 4567")).toBe("5551234567");
    expect(normalizePhone("555.123.4567")).toBe("5551234567");
    expect(normalizePhone("555-1234")).toBe("5551234"); // truly unusable: stays short and is rejected
  });
  it("takes five digits from ZIP+4", () => {
    expect(normalizeZip("33543-1234")).toBe("33543");
    expect(normalizeZip(" 33543 ")).toBe("33543");
    expect(normalizeZip("FL 33543")).toBe("33543");
    expect(normalizeZip("3354")).toBe("");
  });
  it("trims, lowercases and repairs common email slips", () => {
    expect(normalizeEmail("  John.Doe@GMAIL.com ")).toBe("john.doe@gmail.com");
    expect(normalizeEmail("john@gmial.com")).toBe("john@gmail.com");
    expect(normalizeEmail("john@gmail,com")).toBe("john@gmail.com");
    expect(normalizeEmail("john@gmail")).toBe("john@gmail.com");
    expect(normalizeEmail("john@fairfieldrg.com")).toBe("john@fairfieldrg.com");
    expect(normalizeEmail("not an email")).toBe("notanemail");
  });
  it("trims names", () => {
    expect(cleanName("  Juan   Carlos ")).toBe("Juan Carlos");
  });
});

describe("apply source tracking", () => {
  const memory = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
  };
  it("keeps src and ref through a refresh that lost the URL params", () => {
    const store = memory();
    expect(captureAttribution("tok", new URLSearchParams("src=Facebook&ref=ab12cd"), store)).toEqual({ src: "facebook", ref: "AB12CD" });
    expect(captureAttribution("tok", new URLSearchParams(""), store)).toEqual({ src: "facebook", ref: "AB12CD" });
  });
  it("first touch wins within a session", () => {
    const store = memory();
    captureAttribution("tok", new URLSearchParams("src=qr"), store);
    expect(captureAttribution("tok", new URLSearchParams("src=indeed"), store).src).toBe("qr");
  });
  it("leaves the source empty when the link has none (stored as unknown, never guessed)", () => {
    expect(captureAttribution("tok", new URLSearchParams(""), memory())).toEqual({ src: undefined, ref: undefined });
    expect(sourceLabel(null)).toBe("Unknown");
  });
  it("tags links", () => {
    expect(withSource("https://x.test/apply/abc", "qr")).toBe("https://x.test/apply/abc?src=qr");
    expect(withSource("https://x.test/apply/abc?agency=1", "facebook")).toBe("https://x.test/apply/abc?agency=1&src=facebook");
    expect(withSource("https://x.test/work", null, "AB12CD")).toBe("https://x.test/work?ref=AB12CD");
  });
});
