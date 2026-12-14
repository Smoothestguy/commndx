/**
 * Staffing Map rules: paging, who is "on site now" and where they are drawn, what each layer shows,
 * the project filter and the "Nearby workers" list. Pure functions; the screen only draws what these return.
 */
import { OPEN_STAY_MAX_HOURS } from "./eventOverview";

export const PAGE_SIZE = 1000;
export const PEOPLE_REFRESH_MS = 10 * 60_000;
export const ON_SITE_REFRESH_MS = 2 * 60_000;
export const RADIUS_CHOICES = [25, 50, 100] as const;
export const PROJECT_SCOPE_MILES = 100;
export const CLUSTER = { radius: 50, maxZoom: 11 } as const;

/** Reads every row, 1,000 at a time, until a short page says there are no more. */
export async function pageAll<T>(fetchPage: (from: number, to: number) => Promise<T[]>, size = PAGE_SIZE): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const page = await fetchPage(from, from + size - 1);
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

export type Point = { lat: number; lng: number };
const num = (v: unknown): number | null => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
export const pointOf = (lat: unknown, lng: unknown): Point | null => {
  const a = num(lat), b = num(lng);
  return a == null || b == null || (a === 0 && b === 0) ? null : { lat: a, lng: b };
};

export function milesBetween(a: Point, b: Point): number {
  const R = 3958.8, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type MapSite = { id: string; project_id: string; project_name: string | null; name: string; status: string; lat: number | null; lng: number | null; address?: string | null; city?: string | null; state?: string | null };
export type MapPerson = {
  id: string; first_name: string; last_name: string; email: string | null; phone: string | null; photo_url: string | null; status: string | null;
  home_lat: number | null; home_lng: number | null; address: string | null; city: string | null; state: string | null; zip: string | null;
  geocoded_at: string | null; geocode_source: string | null; is_geocodable: boolean | null; applicant_id: string | null; rating: number | null;
};
export type MapApplicant = {
  id: string; first_name: string; last_name: string; email: string | null; phone: string | null; photo_url: string | null; status: string | null;
  home_lat: number | null; home_lng: number | null; address: string | null; city: string | null; state: string | null; home_zip: string | null;
  geocoded_at: string | null; geocode_source: string | null; is_geocodable: boolean | null; do_not_rehire: boolean | null;
  availability_status: string | null; available_from: string | null; availability_updated_at: string | null;
};
export type OpenEntry = {
  id: string; personnel_id: string | null; project_id: string | null; project_name?: string | null; location_id: string | null; clock_in_at: string | null;
  clock_in_lat: number | null; clock_in_lng: number | null; last_location_lat: number | null; last_location_lng: number | null;
  last_location_check_at: string | null; is_on_lunch: boolean | null;
};
export type OpenStay = { visit_personnel_id: string; personnel_id: string | null; first_name: string | null; last_name: string | null; location_id: string | null; location_name: string | null; project_id: string | null; in_at: string };

export type PositionSource = "gps" | "clock_in" | "site";
/** Where a clocked-in person is drawn: last GPS, else the clock-in GPS, else their job site. */
export function onSitePosition(e: Pick<OpenEntry, "clock_in_lat" | "clock_in_lng" | "last_location_lat" | "last_location_lng"> | null, site: Pick<MapSite, "lat" | "lng"> | null | undefined): (Point & { source: PositionSource }) | null {
  const last = e ? pointOf(e.last_location_lat, e.last_location_lng) : null;
  if (last) return { ...last, source: "gps" };
  const start = e ? pointOf(e.clock_in_lat, e.clock_in_lng) : null;
  if (start) return { ...start, source: "clock_in" };
  const at = site ? pointOf(site.lat, site.lng) : null;
  return at ? { ...at, source: "site" } : null;
}

export type OnSitePerson = {
  key: string; personnel_id: string; name: string; since: string; project_id: string | null; project_name: string | null;
  location_id: string | null; location_name: string | null; position: (Point & { source: PositionSource }) | null;
  last_location_check_at: string | null; is_on_lunch: boolean;
};

/**
 * Everyone clocked in right now, one row per person: open clock-ins plus open site sign-ins (started within the
 * last 18 hours, the same window as the Event overview). People without any position are still counted.
 */
export function onSiteNow(
  entries: OpenEntry[], stays: OpenStay[], sites: MapSite[], names: Record<string, string>, assignedSite: Record<string, string> = {}, now = Date.now(),
): OnSitePerson[] {
  const siteById = new Map(sites.map((s) => [s.id, s]));
  const out = new Map<string, OnSitePerson>();
  for (const s of stays) {
    if (!s.personnel_id) continue;
    const t = Date.parse(s.in_at);
    if (Number.isNaN(t) || t > now || now - t > OPEN_STAY_MAX_HOURS * 3_600_000) continue;
    const site = s.location_id ? siteById.get(s.location_id) : undefined;
    out.set(s.personnel_id, {
      key: `onsite:${s.personnel_id}`, personnel_id: s.personnel_id, name: [s.first_name, s.last_name].filter(Boolean).join(" ") || names[s.personnel_id] || "Unknown",
      since: s.in_at, project_id: s.project_id ?? site?.project_id ?? null, project_name: site?.project_name ?? null,
      location_id: s.location_id, location_name: s.location_name ?? site?.name ?? null, position: onSitePosition(null, site), last_location_check_at: null, is_on_lunch: false,
    });
  }
  for (const e of entries) {
    if (!e.personnel_id || !e.clock_in_at) continue;
    const prev = out.get(e.personnel_id);
    const siteId = e.location_id ?? prev?.location_id ?? assignedSite[e.personnel_id] ?? null;
    const site = siteId ? siteById.get(siteId) : undefined;
    out.set(e.personnel_id, {
      key: `onsite:${e.personnel_id}`, personnel_id: e.personnel_id, name: names[e.personnel_id] || prev?.name || "Unknown", since: prev?.since ?? e.clock_in_at,
      project_id: e.project_id ?? site?.project_id ?? null, project_name: e.project_name ?? site?.project_name ?? null,
      location_id: siteId, location_name: site?.name ?? prev?.location_name ?? null, position: onSitePosition(e, site),
      last_location_check_at: e.last_location_check_at, is_on_lunch: !!e.is_on_lunch,
    });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export type LayerKey = "sites" | "onsite" | "personnel" | "applicants";
export type Layers = Record<LayerKey, boolean>;
export const ALL_LAYERS: Layers = { sites: true, onsite: true, personnel: true, applicants: true };
export const LAYER_LABEL: Record<LayerKey, string> = { sites: "Job sites", onsite: "On site now", personnel: "Personnel homes", applicants: "Applicants" };
export const KIND_COLOR = { onsite: "#16a34a", personnel: "#2563eb", applicant: "#f59e0b" } as const;
export type PersonKindOnMap = keyof typeof KIND_COLOR;

/** Sites of one project (or all), and a test for "around those sites" used to trim people when a project is chosen. */
export function projectScope(projectId: string | null, sites: MapSite[], miles = PROJECT_SCOPE_MILES) {
  const scoped = projectId ? sites.filter((s) => s.project_id === projectId) : sites;
  const anchors = scoped.map((s) => pointOf(s.lat, s.lng)).filter((p): p is Point => !!p);
  const near = (p: Point) => !projectId || anchors.some((a) => milesBetween(a, p) <= miles);
  return { sites: scoped, near };
}

type Feature = { type: "Feature"; geometry: { type: "Point"; coordinates: [number, number] }; properties: { key: string; kind: PersonKindOnMap; rank: number } };
export type PeopleCollection = { type: "FeatureCollection"; features: Feature[] };

/** The one list of dots the map clusters: on-site crews, personnel homes and applicants, by the layers switched on. */
export function peopleFeatures(
  layers: Layers, data: { onSite: OnSitePerson[]; personnel: MapPerson[]; applicants: MapApplicant[] }, projectId: string | null = null, sites: MapSite[] = [],
): PeopleCollection {
  const scope = projectScope(projectId, sites);
  const features: Feature[] = [];
  const add = (key: string, kind: PersonKindOnMap, rank: number, p: Point | null) => {
    if (p) features.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: { key, kind, rank } });
  };
  if (layers.applicants) for (const a of data.applicants) { const p = pointOf(a.home_lat, a.home_lng); if (p && scope.near(p)) add(`applicant:${a.id}`, "applicant", 0, p); }
  if (layers.personnel) for (const w of data.personnel) { const p = pointOf(w.home_lat, w.home_lng); if (p && scope.near(p)) add(`personnel:${w.id}`, "personnel", 1, p); }
  if (layers.onsite) for (const o of data.onSite) { if (!projectId || o.project_id === projectId) add(o.key, "onsite", 2, o.position); }
  return { type: "FeatureCollection", features };
}

/** Legend numbers: how many people have a map position, out of everyone, and how many can still be looked up. */
export function positionCounts(rows: { home_lat: number | null; home_lng: number | null; is_geocodable: boolean | null }[]) {
  let placed = 0, pending = 0;
  for (const r of rows) { if (pointOf(r.home_lat, r.home_lng)) placed++; else if (r.is_geocodable !== false) pending++; }
  return { placed, total: rows.length, pending, noAddress: rows.length - placed - pending };
}

export type NearbyRow = {
  key: string; kind: "personnel" | "applicant"; id: string; applicantId: string | null; first_name: string; last_name: string; photo_url: string | null; phone: string | null;
  miles: number; rating: number | null; availability_status: string | null; available_from: string | null; availability_updated_at: string | null;
};

/**
 * Who could work a site: active personnel and applicants living within `miles`, closest first.
 * Left out: anyone marked do-not-rehire (the person or their applicant record), rejected or archived applicants,
 * and applicants who already have a personnel record (shown once, as personnel, if that record is active).
 * `craft` keeps only people tagged with that capability category.
 */
export function nearbyWorkers(
  site: Point, miles: number, personnel: MapPerson[], applicants: MapApplicant[],
  opts: { craft?: string | null; craftsByApplicant?: Map<string, Set<string>> } = {},
): NearbyRow[] {
  const applicantById = new Map(applicants.map((a) => [a.id, a]));
  const linked = new Set(personnel.map((p) => p.applicant_id).filter((v): v is string => !!v));
  const hasCraft = (applicantId: string | null) => !opts.craft || (!!applicantId && !!opts.craftsByApplicant?.get(applicantId)?.has(opts.craft));
  const rows: NearbyRow[] = [];
  for (const p of personnel) {
    if (p.status !== "active") continue;
    const at = pointOf(p.home_lat, p.home_lng);
    if (!at) continue;
    const a = p.applicant_id ? applicantById.get(p.applicant_id) : undefined;
    if (a?.do_not_rehire || !hasCraft(p.applicant_id)) continue;
    const d = milesBetween(site, at);
    if (d > miles) continue;
    rows.push({ key: `personnel:${p.id}`, kind: "personnel", id: p.id, applicantId: p.applicant_id, first_name: p.first_name, last_name: p.last_name, photo_url: p.photo_url, phone: p.phone, miles: d,
      rating: p.rating, availability_status: a?.availability_status ?? null, available_from: a?.available_from ?? null, availability_updated_at: a?.availability_updated_at ?? null });
  }
  for (const a of applicants) {
    if (a.do_not_rehire || linked.has(a.id) || a.status === "rejected" || a.status === "archived" || a.status === "inactive") continue;
    const at = pointOf(a.home_lat, a.home_lng);
    if (!at || !hasCraft(a.id)) continue;
    const d = milesBetween(site, at);
    if (d > miles) continue;
    rows.push({ key: `applicant:${a.id}`, kind: "applicant", id: a.id, applicantId: a.id, first_name: a.first_name, last_name: a.last_name, photo_url: a.photo_url, phone: a.phone, miles: d,
      rating: null, availability_status: a.availability_status, available_from: a.available_from, availability_updated_at: a.availability_updated_at });
  }
  return rows.sort((x, y) => x.miles - y.miles || x.last_name.localeCompare(y.last_name));
}

/** How fresh a clocked-in person's GPS is. */
export function staleness(lastCheckAt: string | null, now = Date.now()): "fresh" | "stale" | "very-stale" {
  if (!lastCheckAt) return "very-stale";
  const minutes = Math.floor((now - Date.parse(lastCheckAt)) / 60_000);
  return minutes <= 15 ? "fresh" : minutes <= 60 ? "stale" : "very-stale";
}
