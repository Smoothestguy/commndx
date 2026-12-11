import { describe, expect, test } from "bun:test";
import { PAGE_SIZES, pageWindow, readPageSize, savePageSize, PHONE_DEFAULT_SIZE, DESKTOP_DEFAULT_SIZE } from "./pageSize";

describe("applicants page size", () => {
  test("offers 10, 20, 40, 50 and 100; phone starts at 20 and desktop at 50", () => {
    expect([...PAGE_SIZES]).toEqual([10, 20, 40, 50, 100]);
    expect(PHONE_DEFAULT_SIZE).toBe(20);
    expect(DESKTOP_DEFAULT_SIZE).toBe(50);
  });
  test("labels the rows shown, as in 1–20 of 136", () => {
    expect(pageWindow(1, 20, 136).label).toBe("1–20 of 136");
    const last = pageWindow(7, 20, 136);
    expect(last.label).toBe("121–136 of 136");
    expect(last.hasNext).toBe(false);
    expect(last.hasPrevious).toBe(true);
    expect(pageWindow(2, 20, 136).offset).toBe(20);
  });
  test("a page past the end falls back to the last page; an empty tab is page 1", () => {
    expect(pageWindow(9, 20, 136).page).toBe(7);
    expect(pageWindow(3, 20, 0)).toMatchObject({ page: 1, offset: 0, label: "0 of 0", hasNext: false });
  });
  test("remembers only an offered size and survives blocked storage", () => {
    const store = new Map();
    const original = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); } };
    try {
      expect(readPageSize("k", 20)).toBe(20);
      savePageSize("k", 40);
      expect(readPageSize("k", 20)).toBe(40);
      savePageSize("k", 33);
      expect(readPageSize("k", 20)).toBe(40);
      globalThis.localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
      expect(readPageSize("k", 50)).toBe(50);
      expect(() => savePageSize("k", 10)).not.toThrow();
    } finally { globalThis.localStorage = original; }
  });
});
