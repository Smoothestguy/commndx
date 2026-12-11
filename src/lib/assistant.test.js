import { describe, it, expect } from "bun:test";
import { answerPieces, safePath, HELP_TEXT, COMPANY_TEXT_LINE } from "./assistant";

describe("assistant answers are shown as plain pieces", () => {
  it("bold, in-app links and line breaks", () => {
    expect(answerPieces("**Done**: see [Ana Ruiz](/personnel/abc)\nNext")).toEqual([
      { kind: "bold", text: "Done" }, { kind: "text", text: ": see " }, { kind: "link", text: "Ana Ruiz", path: "/personnel/abc" }, { kind: "break" }, { kind: "text", text: "Next" }]);
  });
  it("markup and outside links never become live", () => {
    const p = answerPieces('<img src=x onerror=alert(1)> [click](https://evil.example) [x](javascript:alert(1))');
    expect(p.every((x) => x.kind === "text")).toBe(true);
    expect(p.map((x) => x.text).join("")).toContain("<img src=x onerror=alert(1)>");
    expect(safePath("//evil.example")).toBeNull(); expect(safePath("/projects/1/locations/2?tab=crew")).toBe("/projects/1/locations/2?tab=crew");
  });
});
describe("help wording", () => {
  it("both languages have every line, and the company text line", () => {
    expect(Object.keys(HELP_TEXT.es).sort()).toEqual(Object.keys(HELP_TEXT.en).sort());
    expect(COMPANY_TEXT_LINE).toBe("(855) 501-5395");
    for (const l of ["en", "es"]) expect(HELP_TEXT[l].callFailed).toContain("(855) 501-5395");
  });
  it("workers never see pay wording", () => {
    for (const l of ["en", "es"]) expect(JSON.stringify(HELP_TEXT[l])).not.toMatch(/\bpay\b|pago|wage|salario|compensa/i);
  });
});
