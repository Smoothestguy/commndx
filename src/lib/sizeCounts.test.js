import { test, expect } from "bun:test";
import { sizeCounts, sizeSummary, sizesLabel } from "./sizeCounts";

test("boots are counted per size in numeric order", () => {
  expect(sizeCounts(["10", "9", "10", "9", "9", "10", "10", null, ""])).toBe("9×3, 10×4");
  expect(sizeCounts(["10.5", "9", "10"])).toBe("9×1, 10×1, 10.5×1");
});
test("shirts follow S to 5XL and people without both sizes are counted as missing", () => {
  const s = sizeSummary([{ shirt_size: "XL", boot_size: "10" }, { shirt_size: "M", boot_size: "9" }, { shirt_size: "XL" }, {}, null]);
  expect(s.shirts).toBe("M×1, XL×2");
  expect(s.boots).toBe("9×1, 10×1");
  expect(s.missing).toBe(3);
});
test("roster cell shows shirt and boot", () => {
  expect(sizesLabel({ shirt_size: "L", boot_size: "10.5" })).toBe("L · boot 10.5");
  expect(sizesLabel({})).toBe("");
});
