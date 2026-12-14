import type { ChangeEvent, FocusEvent } from "react";

/** Show an unset saved zero as an empty optional number field. */
export function zeroAsUndefined(value: number | null | undefined): number | undefined {
  return value ? value : undefined;
}

/** Controlled-input variant that also handles values stored as strings. */
export function zeroAsEmpty<T extends number | string | null | undefined>(
  value: T,
): Exclude<T, null | undefined> | "" {
  if (value == null || value === "") return "";
  if (typeof value === "number") return (value === 0 ? "" : value) as Exclude<T, null | undefined> | "";
  return value.trim() !== "" && Number(value) === 0
    ? ""
    : value as Exclude<T, null | undefined>;
}

/** React Hook Form setValueAs: blank stays undefined instead of becoming NaN. */
export function optionalNumber(value: unknown): number | undefined {
  return value === "" || value == null ? undefined : Number(value);
}

export function stripLeadingZeros(value: string): string {
  if (!/^[+-]?\d+(?:\.\d*)?$/.test(value)) return value;
  return value.replace(/^([+-]?)0+(?=\d)/, "$1");
}

export function handleNumberFocus(
  event: FocusEvent<HTMLInputElement>,
  onFocus?: React.FocusEventHandler<HTMLInputElement>,
): void {
  event.currentTarget.select();
  onFocus?.(event);
}

export function handleNumberBlur(
  event: FocusEvent<HTMLInputElement>,
  onChange?: React.ChangeEventHandler<HTMLInputElement>,
  onBlur?: React.FocusEventHandler<HTMLInputElement>,
): void {
  const normalized = stripLeadingZeros(event.currentTarget.value);
  if (normalized !== event.currentTarget.value) {
    event.currentTarget.value = normalized;
    onChange?.(event as unknown as ChangeEvent<HTMLInputElement>);
  }
  onBlur?.(event);
}
