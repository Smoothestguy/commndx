// Apply-form input clean-up: fix what can be fixed instead of rejecting it, and only report an
// error when the value is truly unusable.
import { suggestEmailFix } from "@/lib/emailTypo";

const PROVIDERS = ["gmail", "yahoo", "hotmail", "outlook", "icloud", "aol", "live", "msn"];

/** Trim and collapse inner spaces. */
export const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/** Digits only; a leading country code 1 is dropped (+1 555 123 4567 → 5551234567). */
export function normalizePhone(v: unknown): string {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d;
}

/** First five digits of a ZIP or ZIP+4; "" when there is no five-digit run. */
export function normalizeZip(v: unknown): string {
  const m = String(v ?? "").match(/\d{5}/);
  return m ? m[0] : "";
}

/** Trim, lowercase, remove spaces, repair obvious slips (comma for dot, missing .com, common domain typos). */
export function normalizeEmail(v: unknown): string {
  let e = String(v ?? "").trim().toLowerCase().replace(/\s+/g, "").replace(/^mailto:/, "");
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  let domain = e.slice(at + 1).replace(/,/g, ".").replace(/\.{2,}/g, ".").replace(/^\.+|\.+$/g, "");
  if (PROVIDERS.includes(domain)) domain = `${domain}.com`;
  e = `${e.slice(0, at)}@${domain}`;
  return suggestEmailFix(e) ?? e;
}
