import { describe, expect, it, mock } from "bun:test";
import {
  handleNumberBlur,
  handleNumberFocus,
  optionalNumber,
  stripLeadingZeros,
  zeroAsEmpty,
  zeroAsUndefined,
} from "./numberInput";

const focusEvent = (value, select = mock(() => {})) => ({
  currentTarget: { value, select },
});

describe("number input focus and blur", () => {
  it("selects the whole existing value and preserves the original focus handler", () => {
    const calls = [];
    const event = focusEvent("0", mock(() => calls.push("select")));
    handleNumberFocus(event, () => calls.push("original focus"));
    expect(calls).toEqual(["select", "original focus"]);
  });

  it("replaces leading zeros on blur and notifies change before the original blur handler", () => {
    const event = focusEvent("020");
    const calls = [];
    handleNumberBlur(
      event,
      (e) => calls.push(`change:${e.currentTarget.value}`),
      (e) => calls.push(`blur:${e.currentTarget.value}`),
    );
    expect(event.currentTarget.value).toBe("20");
    expect(calls).toEqual(["change:20", "blur:20"]);
  });

  it("keeps decimals and other already-normalized values untouched", () => {
    for (const value of ["0.50", "20", "-0.50", "", "1e3"]) {
      const event = focusEvent(value);
      const onChange = mock(() => {});
      const onBlur = mock(() => {});
      handleNumberBlur(event, onChange, onBlur);
      expect(event.currentTarget.value).toBe(value);
      expect(onChange).not.toHaveBeenCalled();
      expect(onBlur).toHaveBeenCalledTimes(1);
    }
  });
});

describe("leading zero normalization", () => {
  it.each([
    ["020", "20"],
    ["000", "0"],
    ["-020", "-20"],
    ["00.50", "0.50"],
    ["020.50", "20.50"],
    ["0.50", "0.50"],
    ["000.", "0."],
  ])("normalizes %s to %s", (value, expected) => {
    expect(stripLeadingZeros(value)).toBe(expected);
  });
});

describe("blank and zero form values", () => {
  it("starts zero and null rates empty while retaining nonzero rates", () => {
    expect(zeroAsUndefined(0)).toBeUndefined();
    expect(zeroAsUndefined(null)).toBeUndefined();
    expect(zeroAsUndefined(20)).toBe(20);
    expect(zeroAsEmpty(0)).toBe("");
    expect(zeroAsEmpty("0.00")).toBe("");
    expect(zeroAsEmpty(null)).toBe("");
    expect(zeroAsEmpty("0.50")).toBe("0.50");
    expect(zeroAsEmpty(20)).toBe(20);
  });

  it("converts blank input to undefined instead of NaN", () => {
    expect(optionalNumber("")).toBeUndefined();
    expect(optionalNumber(null)).toBeUndefined();
    expect(optionalNumber(undefined)).toBeUndefined();
    expect(optionalNumber("20")).toBe(20);
    expect(optionalNumber("0.50")).toBe(0.5);
  });
});
