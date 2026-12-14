import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  ADDRESS_LIMITS, ADDRESS_WORDS, addressKey, addressStepComplete, afterCheck, applySuggestion, assembleStreet, needsAddressCheck,
  parseSuggestions, pointForSave, safeHomePoint, shouldSuggest, splitStreet, suggestUrl, unitAnswered, unitLabel, withSplitUnit,
} from "./onboardingAddress";

const base = { address: "123 Main St", city: "Tampa", state: "FL", zip: "33602" };

describe("apartment rule", () => {
  test("the question must be answered", () => {
    expect(unitAnswered({ ...base })).toBe(false);
    expect(unitAnswered({ ...base, has_unit: "" })).toBe(false);
    expect(addressStepComplete({ ...base, has_unit: "" })).toBe(false);
  });
  test("No needs nothing more", () => {
    expect(addressStepComplete({ ...base, has_unit: "no" })).toBe(true);
  });
  test("Yes makes the unit required", () => {
    expect(addressStepComplete({ ...base, has_unit: "yes", unit: "" })).toBe(false);
    expect(addressStepComplete({ ...base, has_unit: "yes", unit: "   " })).toBe(false);
    expect(addressStepComplete({ ...base, has_unit: "yes", unit: "4B" })).toBe(true);
  });
  test("street, city, state and ZIP are still required", () => {
    for (const k of ["address", "city", "state", "zip"]) expect(addressStepComplete({ ...base, has_unit: "no", [k]: " " })).toBe(false);
  });
});

describe("address assembly", () => {
  test("unit is appended to the street line", () => {
    expect(assembleStreet("123 Main St", "yes", "4B")).toBe("123 Main St Apt 4B");
    expect(assembleStreet(" 123  Main St ", "yes", "#4B")).toBe("123 Main St Apt 4B");
    expect(assembleStreet("123 Main St", "yes", "Lot 12")).toBe("123 Main St Lot 12");
    expect(assembleStreet("123 Main St", "yes", "unit 3")).toBe("123 Main St unit 3");
    expect(assembleStreet("123 Main St", "yes", "Apt. 7")).toBe("123 Main St Apt. 7");
  });
  test("No, or no answer, saves the street alone even when a unit was typed earlier", () => {
    expect(assembleStreet("123 Main St", "no", "4B")).toBe("123 Main St");
    expect(assembleStreet("123 Main St", "", "4B")).toBe("123 Main St");
    expect(assembleStreet("123 Main St", "yes", "")).toBe("123 Main St");
  });
  test("unit label", () => {
    expect(unitLabel("4B")).toBe("Apt 4B");
    expect(unitLabel("Lote 5")).toBe("Lote 5");
    expect(unitLabel("")).toBe("");
  });
  test("a saved line is split back out", () => {
    expect(splitStreet("123 Main St Apt 4B")).toEqual({ street: "123 Main St", unit: "4B" });
    expect(splitStreet("123 Main St, Apt. #4B")).toEqual({ street: "123 Main St", unit: "4B" });
    expect(splitStreet("123 Main St #12")).toEqual({ street: "123 Main St", unit: "12" });
    expect(splitStreet("123 Main St Lot 12")).toEqual({ street: "123 Main St", unit: "Lot 12" });
    expect(splitStreet("9 Oak Ave Unit B")).toEqual({ street: "9 Oak Ave", unit: "Unit B" });
  });
  test("street names are not mistaken for units", () => {
    for (const line of ["123 Main St", "500 Lot Rd", "77 Suite Ln", "1200 Space Center Blvd", "45 Unit Way", "Lot 12"]) {
      expect(splitStreet(line)).toEqual({ street: line, unit: "" });
    }
  });
  test("assemble then split gives the same parts back", () => {
    for (const unit of ["4B", "12", "Lot 12", "Unit 3", "Ste 200", "B"]) {
      const line = assembleStreet("123 Main St", "yes", unit);
      const back = splitStreet(line);
      expect(back.street).toBe("123 Main St");
      expect(assembleStreet(back.street, "yes", back.unit)).toBe(line);
    }
  });
  test("older progress and the address on file fill the apartment answer", () => {
    expect(withSplitUnit({ ...base, address: "123 Main St Apt 4B", has_unit: "" })).toMatchObject({ address: "123 Main St", has_unit: "yes", unit: "4B" });
    expect(withSplitUnit({ ...base, has_unit: "" }).has_unit).toBe(""); // no unit found: the worker still has to answer
    const answered = { ...base, address: "123 Main St Apt 4B", has_unit: "no" };
    expect(withSplitUnit(answered)).toBe(answered); // an answer already given is never changed
  });
});

describe("suggestions", () => {
  test("nothing is asked under three characters or for the picked text", () => {
    expect(ADDRESS_LIMITS).toMatchObject({ minChars: 3, debounceMs: 300, timeoutMs: 5000 });
    expect(shouldSuggest("12", null)).toBe(false);
    expect(shouldSuggest("  1  ", null)).toBe(false);
    expect(shouldSuggest("123", null)).toBe(true);
    expect(shouldSuggest("123 Main St", "123 Main St")).toBe(false);
  });
  test("request is US addresses with autocomplete", () => {
    const u = new URL(suggestUrl("123 main", "pk.test"));
    expect(u.origin + u.pathname).toBe("https://api.mapbox.com/search/geocode/v6/forward");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ q: "123 main", autocomplete: "true", types: "address", country: "us", limit: "5" });
  });
  const feature = (over = {}) => ({ id: "x", properties: { mapbox_id: "m1", name: "123 Example Street", coordinates: { latitude: 27.95, longitude: -82.46 },
    context: { address: { name: "123 Example Street" }, place: { name: "Tampa" }, region: { region_code: "FL" }, postcode: { name: "33602" }, ...over } } });
  test("an answer becomes street, city, state and ZIP", () => {
    expect(parseSuggestions({ features: [feature()] })).toEqual([{ id: "m1", street: "123 Example Street", city: "Tampa", state: "FL", zip: "33602", label: "Tampa, FL 33602", lat: 27.95, lng: -82.46 }]);
  });
  test("incomplete or odd answers are left out", () => {
    expect(parseSuggestions({ features: [feature({ postcode: undefined }), feature({ region: { region_code: "Florida" } })] })).toEqual([]);
    expect(parseSuggestions(null)).toEqual([]);
    expect(parseSuggestions({ features: "x" })).toEqual([]);
  });
  test("picking fills the four fields, keeps the apartment answer and remembers the point for that address", () => {
    const [s] = parseSuggestions({ features: [feature()] });
    const next = applySuggestion({ address: "123 ex", city: "", state: "", zip: "", has_unit: "yes", unit: "4B" }, s);
    expect(next).toMatchObject({ address: "123 Example Street", city: "Tampa", state: "FL", zip: "33602", has_unit: "yes", unit: "4B" });
    expect(pointForSave(next)).toEqual({ lat: 27.95, lng: -82.46, source: "mapbox" });
    expect(pointForSave({ ...next, zip: "33603" })).toBeNull(); // edited afterwards: the point no longer belongs to it
    expect(pointForSave({ ...next, unit: "9" })).toEqual({ lat: 27.95, lng: -82.46, source: "mapbox" }); // the unit does not move the building
  });
});

describe("address check", () => {
  test("each address is checked once", () => {
    const form = { ...base, has_unit: "no" };
    expect(needsAddressCheck(form)).toBe(true);
    const ok = afterCheck(form, { match: true, lat: 27.9, lng: -82.4 });
    expect(needsAddressCheck(ok)).toBe(false);
    expect(needsAddressCheck({ ...ok, address: "125 Main St" })).toBe(true);
    expect(addressKey({ ...base, zip: "33602-1234" })).toBe(addressKey(base));
  });
  test("a Census match replaces the suggestion's point", () => {
    const withPick = { ...base, home_point: { lat: 1, lng: 1, source: "mapbox", key: addressKey(base) } };
    expect(pointForSave(afterCheck(withPick, { match: true, lat: 27.9, lng: -82.4 }))).toEqual({ lat: 27.9, lng: -82.4, source: "census" });
  });
  test("no answer (error, timeout) or 'It's correct, continue' keeps the picked point and moves on", () => {
    const withPick = { ...base, home_point: { lat: 27.95, lng: -82.46, source: "mapbox", key: addressKey(base) } };
    const next = afterCheck(withPick, null);
    expect(needsAddressCheck(next)).toBe(false);
    expect(pointForSave(next)).toEqual({ lat: 27.95, lng: -82.46, source: "mapbox" });
    expect(pointForSave(afterCheck(base, null))).toBeNull();
  });
  test("points outside the US or of unknown origin are never saved", () => {
    expect(safeHomePoint({ lat: 48.85, lng: 2.35, source: "census", key: "k" })).toBeNull();
    expect(safeHomePoint({ lat: 27.9, lng: -82.4, source: "typed", key: "k" })).toBeNull();
    expect(safeHomePoint({ lat: "27.9", lng: -82.4, source: "census", key: "k" })).toBeNull();
    expect(safeHomePoint({ lat: 27.9, lng: -82.4, source: "census", key: "k" })).toEqual({ lat: 27.9, lng: -82.4, source: "census", key: "k" });
  });
});

describe("owner wording", () => {
  test("English and Spanish", () => {
    expect(ADDRESS_WORDS.unitQuestion).toEqual({ en: "Do you live in an apartment, unit, or mobile home lot?", es: "¿Vive en un apartamento, unidad o lote de casa móvil?" });
    expect(ADDRESS_WORDS.unconfirmed).toEqual({ en: "We couldn't confirm this address. Please check it.", es: "No pudimos confirmar esta dirección. Revísela." });
    expect(ADDRESS_WORDS.unitLabel.en).toBe("Apt / Unit / Lot #");
    expect(ADDRESS_WORDS.edit.en).toBe("Edit");
    expect(ADDRESS_WORDS.continueAnyway.en).toBe("It's correct, continue");
    for (const w of Object.values(ADDRESS_WORDS)) { expect(w.en.length).toBeGreaterThan(0); expect(w.es.length).toBeGreaterThan(0); }
  });
});

describe("wiring", () => {
  const page = readFileSync("src/pages/PersonnelOnboarding.tsx", "utf8");
  const hook = readFileSync("src/integrations/supabase/hooks/usePersonnelOnboarding.ts", "utf8");
  const fn = readFileSync("supabase/functions/check-address/index.ts", "utf8");
  test("the step uses the rule, and the joined street line is what is sent and printed", () => {
    expect(page).toContain("return addressStepComplete(formData);");
    expect(page).toContain("formData: { ...formData, address: streetLine } as OnboardingFormData");
    expect(page).toContain("homePoint: pointForSave(formData)");
    expect(page).not.toContain('address: formData.address || ""');
  });
  test("only a 'no match' answer stops the step, and it can be overridden", () => {
    expect(page).toContain('if (result?.match === false) { setAddressCheck("unconfirmed"); return; }');
    expect(page).toContain("onContinue={confirmAddressAnyway}");
  });
  test("the point travels in the existing completion call", () => {
    expect(hook).toContain("p_args: homePoint ? { ...completionArgs, p_home: homePoint } : completionArgs");
  });
  test("the check uses the free Census service behind a live onboarding link and keeps nothing", () => {
    expect(fn).toContain("geocoding.geo.census.gov/geocoder/locations/onelineaddress");
    expect(fn).toContain("benchmark: 'Public_AR_Current'");
    expect(fn).toContain("personnel_onboarding_tokens");
    expect(fn).not.toMatch(/console\.(log|error|warn)/);
    expect(fn).not.toMatch(/\.(insert|update|upsert|delete)\(/);
    expect(fn).not.toMatch(/googleapis|maps\.google/i);
  });
  test("finishing onboarding saves the point only into the existing map fields", () => {
    const sql = readFileSync("drizzle/migrations/0209_onboarding_save_home_point.sql", "utf8");
    expect(sql).not.toMatch(/alter\s+table|add\s+column|create\s+table/i);
    expect(sql).toContain("SET home_lat = v_lat, home_lng = v_lng, geocoded_at = now(), geocode_source = v_source, is_geocodable = true");
    expect(sql).toContain("WHEN 'census' THEN 'census_onboarding' WHEN 'mapbox' THEN 'mapbox_onboarding'");
    expect(sql).toContain("v_lat BETWEEN 17 AND 72 AND v_lng BETWEEN -180 AND -64");
    expect(sql).toContain("EXCEPTION WHEN OTHERS THEN"); // a problem with the point never undoes a finished onboarding
  });
});
