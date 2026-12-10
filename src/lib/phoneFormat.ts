/** US phone digits only (max 10); a leading country code 1 is dropped. */
export function phoneDigits(raw: string | null | undefined): string {
  const d = String(raw ?? "").replace(/\D/g, "");
  return (d.length >= 11 && d.startsWith("1") ? d.slice(1) : d).slice(0, 10);
}

/** (555) 123-4567 as the digits arrive. */
export function formatPhone(raw: string | null | undefined): string {
  const d = phoneDigits(raw);
  if (!d) return "";
  if (d.length < 4) return `(${d}`;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/**
 * Digits after an edit of the formatted field. Deleting only a formatting character
 * (the ")" or "-") removes the digit before it, so Backspace never gets stuck.
 */
export function nextPhoneDigits(prev: string | null | undefined, typed: string): string {
  const before = phoneDigits(prev);
  const after = phoneDigits(typed);
  if (after === before && typed.length < formatPhone(before).length) return before.slice(0, -1);
  return after;
}
