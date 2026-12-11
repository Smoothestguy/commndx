import { describe, expect, test } from "bun:test";
import { extract } from "../../../scripts/i18n/files";
import dict from "./es.json";
import { compile, toSpanish } from "./autoSpanish";
import { GATE_TEXT } from "../linkGate";

describe("Spanish for worker-facing screens", () => {
  const { exact, patterns } = extract();
  test("every string on those screens has Spanish (run: bun scripts/i18n/translate.ts)", () => {
    const missing = [...exact].filter((s) => !dict.exact[s]);
    expect(missing).toEqual([]);
    expect([...patterns].filter((s) => !dict.patterns[s])).toEqual([]);
  });
  test("no Spanish entry is empty, and placeholders survive", () => {
    for (const [en, es] of Object.entries(dict.exact)) expect(String(es).trim().length > 0 || en).toBe(true);
    for (const [en, es] of Object.entries(dict.patterns)) for (const p of en.match(/\{\d+\}/g) ?? []) expect(es).toContain(p);
  });
  test("only whole known strings are replaced; values and spacing are kept", () => {
    const d = compile({ exact: { "Sign Out": "Cerrar sesión" }, patterns: { "File exceeds {0}MB limit": "El archivo supera el límite de {0} MB" } });
    expect(toSpanish(d, "  Sign Out ")).toBe("  Cerrar sesión ");
    expect(toSpanish(d, "File exceeds 15MB limit")).toBe("El archivo supera el límite de 15 MB");
    expect(toSpanish(d, "Maria Sign Out Lopez")).toBeNull();
    expect(toSpanish(d, "constructor")).toBeNull();
  });
  test("the code step has the same words in both languages", () => {
    expect(Object.keys(GATE_TEXT.es).sort()).toEqual(Object.keys(GATE_TEXT.en).sort());
  });
});
