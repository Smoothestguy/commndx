// Sort & filter choices of the applicants lists (phone and desktop). The database applies them across every page;
// this file only holds the choices, their labels and how they are remembered on this device.
export type ApplicantSort = "newest" | "oldest" | "name_az" | "name_za" | "last_az" | "city_az" | "closest";
export const SORTS: { value: ApplicantSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name_az", label: "Name A–Z" },
  { value: "name_za", label: "Name Z–A" },
  { value: "last_az", label: "Last name A–Z" },
  { value: "city_az", label: "City A–Z" },
  { value: "closest", label: "Closest to site" },
];
export const DEFAULT_SORT: ApplicantSort = "newest";

export type YesNo = "" | "yes" | "no";
export type AppliedRange = "" | "today" | "7" | "30" | "custom";
export interface ApplicantFilters {
  sex: string[]; photo: YesNo; returning: YesNo; sizes: YesNo; states: string[];
  applied: AppliedRange; from: string; to: string; lang: string[]; onboarding: string[]; assigned: YesNo;
}
export interface ApplicantListPrefs { sort: ApplicantSort; filters: ApplicantFilters }

export const NO_FILTERS: ApplicantFilters = { sex: [], photo: "", returning: "", sizes: "", states: [], applied: "", from: "", to: "", lang: [], onboarding: [], assigned: "" };
export const DEFAULT_PREFS: ApplicantListPrefs = { sort: DEFAULT_SORT, filters: NO_FILTERS };

export const SEX = [{ value: "male", label: "Male" }, { value: "female", label: "Female" }, { value: "none", label: "Not given" }];
export const PHOTO = [{ value: "yes", label: "Has photo" }, { value: "no", label: "No photo" }];
export const YES_NO = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];
export const APPLIED = [{ value: "today", label: "Today" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "custom", label: "Custom" }];
export const LANG = [{ value: "en", label: "EN" }, { value: "es", label: "ES" }];
export const ONBOARDING = [{ value: "not_started", label: "Not started" }, { value: "in_progress", label: "In progress" }, { value: "done", label: "Done" }];

/** "Closest to site" needs a selected site; without one the list falls back to newest first. */
export const effectiveSort = (sort: ApplicantSort, siteSelected: boolean): ApplicantSort => (sort === "closest" && !siteSelected ? DEFAULT_SORT : sort);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const localDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** What the database receives: only the filters that are set. Days are this device's calendar days. */
export function serverFilters(f: ApplicantFilters, now: Date = new Date()): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.sex.length) out.sex = f.sex;
  if (f.photo) out.photo = f.photo;
  if (f.returning) out.returning = f.returning;
  if (f.sizes) out.sizes = f.sizes;
  if (f.states.length) out.states = f.states;
  if (f.lang.length) out.lang = f.lang;
  if (f.onboarding.length) out.onboarding = f.onboarding;
  if (f.assigned) out.assigned = f.assigned;
  const today = startOfDay(now);
  if (f.applied === "today") out.applied_from = today.toISOString();
  else if (f.applied === "7") out.applied_from = addDays(today, -6).toISOString();
  else if (f.applied === "30") out.applied_from = addDays(today, -29).toISOString();
  else if (f.applied === "custom") {
    if (DAY.test(f.from)) out.applied_from = localDay(f.from).toISOString();
    if (DAY.test(f.to)) out.applied_to = addDays(localDay(f.to), 1).toISOString();
  }
  return out;
}

export interface ActiveChip { key: string; label: string; remove: (p: ApplicantListPrefs) => ApplicantListPrefs }
const labelOf = (list: { value: string; label: string }[], v: string) => list.find((o) => o.value === v)?.label ?? v;
const without = (list: string[], v: string) => list.filter((x) => x !== v);
const setF = (patch: (f: ApplicantFilters) => Partial<ApplicantFilters>) => (p: ApplicantListPrefs): ApplicantListPrefs => ({ ...p, filters: { ...p.filters, ...patch(p.filters) } });

/** The active choices, one removable chip each. The count on the button is the number of chips. */
export function activeChips(p: ApplicantListPrefs, siteSelected: boolean): ActiveChip[] {
  const f = p.filters, chips: ActiveChip[] = [];
  const sort = effectiveSort(p.sort, siteSelected);
  if (sort !== DEFAULT_SORT) chips.push({ key: "sort", label: `Sort: ${labelOf(SORTS, sort)}`, remove: (x) => ({ ...x, sort: DEFAULT_SORT }) });
  for (const v of f.sex) chips.push({ key: `sex:${v}`, label: `Sex: ${labelOf(SEX, v)}`, remove: setF((x) => ({ sex: without(x.sex, v) })) });
  if (f.photo) chips.push({ key: "photo", label: labelOf(PHOTO, f.photo), remove: setF(() => ({ photo: "" })) });
  if (f.returning) chips.push({ key: "returning", label: `Returning applicant: ${labelOf(YES_NO, f.returning)}`, remove: setF(() => ({ returning: "" })) });
  if (f.sizes) chips.push({ key: "sizes", label: `Sizes on file: ${labelOf(YES_NO, f.sizes)}`, remove: setF(() => ({ sizes: "" })) });
  for (const v of f.states) chips.push({ key: `state:${v}`, label: `State: ${v}`, remove: setF((x) => ({ states: without(x.states, v) })) });
  if (f.applied === "custom") { if (DAY.test(f.from) || DAY.test(f.to)) chips.push({ key: "applied", label: `Applied: ${f.from || "…"} to ${f.to || "…"}`, remove: setF(() => ({ applied: "", from: "", to: "" })) }); }
  else if (f.applied) chips.push({ key: "applied", label: `Applied: ${labelOf(APPLIED, f.applied).toLowerCase()}`, remove: setF(() => ({ applied: "", from: "", to: "" })) });
  for (const v of f.lang) chips.push({ key: `lang:${v}`, label: `Language: ${labelOf(LANG, v)}`, remove: setF((x) => ({ lang: without(x.lang, v) })) });
  for (const v of f.onboarding) chips.push({ key: `onb:${v}`, label: `Onboarding: ${labelOf(ONBOARDING, v).toLowerCase()}`, remove: setF((x) => ({ onboarding: without(x.onboarding, v) })) });
  if (f.assigned) chips.push({ key: "assigned", label: `Assigned to a site: ${labelOf(YES_NO, f.assigned)}`, remove: setF(() => ({ assigned: "" })) });
  return chips;
}

// ---- Remembered per signed-in user on this device ----
export const prefsKey = (userId: string | null | undefined) => `applicants-sort-filter:${userId || "anon"}`;
const strings = (v: unknown, allowed?: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && (!allowed || allowed.includes(x))) : []);
const yesNo = (v: unknown): YesNo => (v === "yes" || v === "no" ? v : "");

/** Anything stored by an older version, or edited by hand, is brought back to known choices. */
export function cleanPrefs(raw: unknown): ApplicantListPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as { sort?: unknown; filters?: Record<string, unknown> };
  const f = (r.filters && typeof r.filters === "object" ? r.filters : {}) as Record<string, unknown>;
  const applied = APPLIED.some((o) => o.value === f.applied) ? (f.applied as AppliedRange) : "";
  return {
    sort: SORTS.some((s) => s.value === r.sort) ? (r.sort as ApplicantSort) : DEFAULT_SORT,
    filters: {
      sex: strings(f.sex, SEX.map((o) => o.value)), photo: yesNo(f.photo), returning: yesNo(f.returning), sizes: yesNo(f.sizes),
      states: strings(f.states).map((s) => s.toUpperCase()).slice(0, 60), applied,
      from: applied === "custom" && typeof f.from === "string" && DAY.test(f.from) ? f.from : "", to: applied === "custom" && typeof f.to === "string" && DAY.test(f.to) ? f.to : "",
      lang: strings(f.lang, LANG.map((o) => o.value)), onboarding: strings(f.onboarding, ONBOARDING.map((o) => o.value)), assigned: yesNo(f.assigned),
    },
  };
}
export function readPrefs(userId: string | null | undefined): ApplicantListPrefs {
  try { const raw = globalThis.localStorage?.getItem(prefsKey(userId)); return raw ? cleanPrefs(JSON.parse(raw)) : DEFAULT_PREFS; } catch { return DEFAULT_PREFS; }
}
export function savePrefs(userId: string | null | undefined, prefs: ApplicantListPrefs): void {
  try { globalThis.localStorage?.setItem(prefsKey(userId), JSON.stringify(prefs)); } catch { /* private mode: the choice lasts for this visit only */ }
}
