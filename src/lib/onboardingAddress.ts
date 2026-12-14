// Address step of worker onboarding. Pure helpers (no I/O): the apartment rule, how the unit is joined to and
// split from the one street line the database keeps, Mapbox suggestion parsing, and which map point may be saved.
import type { PublicLang } from "@/lib/publicLang";

export type HasUnit = "" | "yes" | "no";
export type HomePointSource = "census" | "mapbox";
/** A map point, kept only together with the address it was found for. */
export interface HomePoint { lat: number; lng: number; source: HomePointSource; key: string }
export interface AddressFields {
  address?: string | null; city?: string | null; state?: string | null; zip?: string | null;
  has_unit?: HasUnit | null; unit?: string | null; home_point?: HomePoint | null; address_ok_key?: string | null;
}
export interface AddressSuggestion { id: string; street: string; city: string; state: string; zip: string; label: string; lat: number | null; lng: number | null }

export const ADDRESS_LIMITS = { minChars: 3, debounceMs: 300, suggestions: 5, timeoutMs: 5000 } as const;

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
// Words people write in front of a unit number. "Apt" is added when the worker types only the number.
const DESIGNATOR = "(?:apartment|apt|apto|unit|unidad|lot|lote|suite|ste|space|spc|trailer|trlr|#)";
const HAS_DESIGNATOR = new RegExp(`^${DESIGNATOR}(?:[\\s.#-]|$|(?=\\d))`, "i");
const TRAILING_UNIT = new RegExp(`^(.*?\\S)[,\\s]\\s*(${DESIGNATOR})\\.?\\s*#?\\s*([A-Za-z0-9][A-Za-z0-9-]{0,9})$`, "i");

/** How the worker's unit is written on the street line: "4B" → "Apt 4B"; "Lot 12", "Unit 3" and "#5" stay as typed. */
export function unitLabel(unit: unknown): string {
  const u = clean(unit).replace(/^#\s*/, "");
  if (!u) return "";
  return HAS_DESIGNATOR.test(u) ? u : `Apt ${u}`;
}

/** The one street line that is saved: "123 Main St" + "4B" → "123 Main St Apt 4B". */
export function assembleStreet(street: unknown, hasUnit: unknown, unit: unknown): string {
  const s = clean(street);
  const label = hasUnit === "yes" ? unitLabel(unit) : "";
  return s && label ? `${s} ${label}` : s;
}

/** Splits a saved street line back into street and unit when the unit was added at the end. */
export function splitStreet(line: unknown): { street: string; unit: string } {
  const s = clean(line);
  const m = TRAILING_UNIT.exec(s);
  if (!m) return { street: s, unit: "" };
  const word = m[2].toLowerCase();
  const plainApt = word === "apt" || word === "apartment" || word === "apto" || word === "#";
  // "500 Lot Rd" is a street name, not a unit: a unit has a digit or is one letter.
  if (!/\d/.test(m[3]) && !/^[A-Za-z]$/.test(m[3])) return { street: s, unit: "" };
  const street = m[1].replace(/,$/, "").trim();
  // A line that is only "Lot 12" or "Unit 3" has no street to split from.
  if (!/\d/.test(street) && !/\s/.test(street)) return { street: s, unit: "" };
  return { street, unit: plainApt ? m[3] : `${m[2]} ${m[3]}` };
}

/** Fills the apartment answer from a street line saved earlier (older drafts, the address already on file). */
export function withSplitUnit<T extends AddressFields>(form: T): T {
  if (form.has_unit === "yes" || form.has_unit === "no") return form;
  const { street, unit } = splitStreet(form.address);
  return unit ? { ...form, address: street, has_unit: "yes", unit } : form;
}

/** Yes needs the unit; No needs nothing more; no answer is not allowed. */
export function unitAnswered(form: AddressFields): boolean {
  if (form.has_unit === "no") return true;
  return form.has_unit === "yes" && clean(form.unit) !== "";
}

export function addressStepComplete(form: AddressFields): boolean {
  return clean(form.address) !== "" && clean(form.city) !== "" && clean(form.state) !== "" && clean(form.zip) !== "" && unitAnswered(form);
}

/** Identifies the typed address (without the unit): a check result or a map point belongs to exactly one key. */
export function addressKey(form: AddressFields): string {
  return [clean(form.address), clean(form.city), clean(form.state), clean(form.zip).slice(0, 5)].map((p) => p.toLowerCase()).join("|");
}

export const needsAddressCheck = (form: AddressFields) => form.address_ok_key !== addressKey(form);

const inUS = (lat: unknown, lng: unknown) =>
  typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && lat >= 17 && lat <= 72 && lng >= -180 && lng <= -64;

/** The point sent with the finished form: only when it was found for the address as it is now. */
export function pointForSave(form: AddressFields): { lat: number; lng: number; source: HomePointSource } | null {
  const p = form.home_point;
  if (!p || p.key !== addressKey(form) || !inUS(p.lat, p.lng) || (p.source !== "census" && p.source !== "mapbox")) return null;
  return { lat: p.lat, lng: p.lng, source: p.source };
}

export function safeHomePoint(raw: unknown): HomePoint | null {
  const p = raw as Partial<HomePoint> | null;
  if (!p || typeof p !== "object" || !inUS(p.lat, p.lng) || typeof p.key !== "string" || (p.source !== "census" && p.source !== "mapbox")) return null;
  return { lat: p.lat as number, lng: p.lng as number, source: p.source, key: p.key };
}

/** A confirmed Census point replaces a suggestion's point; an unknown answer keeps what is there. */
export function afterCheck<T extends AddressFields>(form: T, result: { match: boolean; lat?: number; lng?: number } | null): T {
  const key = addressKey(form);
  if (result?.match && inUS(result.lat, result.lng)) {
    return { ...form, address_ok_key: key, home_point: { lat: result.lat as number, lng: result.lng as number, source: "census", key } };
  }
  return { ...form, address_ok_key: key };
}

/** Typing fewer than three characters, or the text of the suggestion just picked, asks nothing. */
export function shouldSuggest(text: string, picked: string | null): boolean {
  const t = clean(text);
  return t.length >= ADDRESS_LIMITS.minChars && t !== clean(picked);
}

export function suggestUrl(text: string, token: string): string {
  const q = new URLSearchParams({ q: clean(text), autocomplete: "true", types: "address", country: "us", language: "en", limit: String(ADDRESS_LIMITS.suggestions), proximity: "ip", access_token: token });
  return `https://api.mapbox.com/search/geocode/v6/forward?${q.toString()}`;
}

/** One Mapbox answer → the four fields. Answers without a street, city, state or ZIP are left out. */
export function parseSuggestions(body: unknown): AddressSuggestion[] {
  const features = (body as { features?: unknown[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out: AddressSuggestion[] = [];
  for (const f of features as Array<Record<string, any>>) {
    const p = f?.properties ?? {}, c = p.context ?? {};
    const street = clean(c.address?.name ?? p.name);
    const city = clean(c.place?.name ?? c.locality?.name ?? c.district?.name);
    const state = clean(c.region?.region_code).toUpperCase();
    const zip = clean(c.postcode?.name);
    if (!street || !city || !/^[A-Z]{2}$/.test(state) || !/^\d{5}/.test(zip)) continue;
    const lat = p.coordinates?.latitude, lng = p.coordinates?.longitude;
    const ok = inUS(lat, lng);
    out.push({ id: String(p.mapbox_id ?? f.id ?? `${street}|${zip}`), street, city, state, zip: zip.slice(0, 5), label: `${city}, ${state} ${zip.slice(0, 5)}`, lat: ok ? lat : null, lng: ok ? lng : null });
  }
  return out.slice(0, ADDRESS_LIMITS.suggestions);
}

/** Picking a suggestion fills street, city, state and ZIP; the apartment answer is untouched. */
export function applySuggestion<T extends AddressFields>(form: T, s: AddressSuggestion): T {
  const next = { ...form, address: s.street, city: s.city, state: s.state, zip: s.zip };
  const key = addressKey(next);
  return { ...next, home_point: s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng, source: "mapbox", key } : null };
}

export const ADDRESS_WORDS = {
  unitQuestion: { en: "Do you live in an apartment, unit, or mobile home lot?", es: "¿Vive en un apartamento, unidad o lote de casa móvil?" },
  yes: { en: "Yes", es: "Sí" },
  no: { en: "No", es: "No" },
  unitLabel: { en: "Apt / Unit / Lot #", es: "Apto / Unidad / Lote #" },
  unitRequired: { en: "Enter your apartment, unit or lot number.", es: "Escriba su número de apartamento, unidad o lote." },
  notListed: { en: "Not listed? Keep typing your address.", es: "¿No aparece? Siga escribiendo su dirección." },
  suggestions: { en: "Address suggestions", es: "Sugerencias de dirección" },
  unconfirmed: { en: "We couldn't confirm this address. Please check it.", es: "No pudimos confirmar esta dirección. Revísela." },
  edit: { en: "Edit", es: "Editar" },
  continueAnyway: { en: "It's correct, continue", es: "Es correcta, continuar" },
  checking: { en: "Checking address…", es: "Revisando la dirección…" },
} as const satisfies Record<string, Record<PublicLang, string>>;
