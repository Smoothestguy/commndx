import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import {
  CLUSTER, ON_SITE_REFRESH_MS, PEOPLE_REFRESH_MS, milesBetween, nearbyWorkers, onSiteNow, onSitePosition, pageAll, peopleFeatures, positionCounts, projectScope, ALL_LAYERS,
} from "./staffingMap";

const read = (p) => fs.readFileSync(path.resolve(__dirname, "..", p), "utf8");
const site = (over = {}) => ({ id: "s1", project_id: "p1", project_name: "Storm", name: "Garner", status: "active", lat: 27.75, lng: -80.4, ...over });
const worker = (over = {}) => ({ id: "w1", first_name: "Ann", last_name: "Lee", status: "active", home_lat: 27.8, home_lng: -80.4, applicant_id: null, rating: 4.5, phone: null, photo_url: null, is_geocodable: true, ...over });
const applicant = (over = {}) => ({ id: "a1", first_name: "Bo", last_name: "Diaz", status: "new", home_lat: 27.9, home_lng: -80.4, do_not_rehire: false, availability_status: "available", available_from: null, availability_updated_at: null, phone: null, photo_url: null, is_geocodable: true, ...over });

describe("Staffing Map loading", () => {
  it("reads every record in pages of 1,000 until a short page (no 1,000-row cut-off)", async () => {
    const all = Array.from({ length: 2345 }, (_, i) => i);
    const asked = [];
    const rows = await pageAll(async (from, to) => { asked.push([from, to]); return all.slice(from, to + 1); });
    expect(rows).toHaveLength(2345);
    expect(asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(await pageAll(async () => [])).toEqual([]);
  });
  it("refreshes people every 10 minutes and on-site every 2", () => {
    expect(PEOPLE_REFRESH_MS).toBe(600000);
    expect(ON_SITE_REFRESH_MS).toBe(120000);
  });
  it("clusters people with the agreed settings", () => expect(CLUSTER).toEqual({ radius: 50, maxZoom: 11 }));
});

describe("On site now", () => {
  const gps = { last_location_lat: 1, last_location_lng: 2, clock_in_lat: 3, clock_in_lng: 4 };
  it("position is the last GPS, else the clock-in GPS, else the job site", () => {
    expect(onSitePosition(gps, site())).toEqual({ lat: 1, lng: 2, source: "gps" });
    expect(onSitePosition({ ...gps, last_location_lat: null, last_location_lng: null }, site())).toEqual({ lat: 3, lng: 4, source: "clock_in" });
    expect(onSitePosition({ last_location_lat: null, last_location_lng: null, clock_in_lat: null, clock_in_lng: null }, site())).toEqual({ lat: 27.75, lng: -80.4, source: "site" });
    expect(onSitePosition(null, site({ lat: null, lng: null }))).toBe(null);
  });
  const now = Date.parse("2026-12-14T15:00:00Z");
  const stay = (over = {}) => ({ visit_personnel_id: "v1", personnel_id: "w1", first_name: "Ann", last_name: "Lee", location_id: "s1", location_name: "Garner", project_id: "p1", in_at: "2026-12-14T12:00:00Z", ...over });
  const entry = (over = {}) => ({ id: "t1", personnel_id: "w2", project_id: "p1", location_id: null, clock_in_at: "2026-12-14T11:00:00Z", clock_in_lat: null, clock_in_lng: null, last_location_lat: null, last_location_lng: null, last_location_check_at: null, is_on_lunch: false, ...over });
  it("counts crews signed in at a site without GPS and shows them at the site", () => {
    const rows = onSiteNow([], [stay(), stay({ visit_personnel_id: "v2", personnel_id: "w3", first_name: "Cy", last_name: "Roe" })], [site()], {}, {}, now);
    expect(rows.map((r) => r.name)).toEqual(["Ann Lee", "Cy Roe"]);
    expect(rows[0].position).toEqual({ lat: 27.75, lng: -80.4, source: "site" });
    expect(rows[0].project_name).toBe("Storm");
  });
  it("a clock-in without GPS or a site on the entry falls back to the person's assigned site", () => {
    const [row] = onSiteNow([entry()], [], [site()], { w2: "Dee Fox" }, { w2: "s1" }, now);
    expect(row.name).toBe("Dee Fox");
    expect(row.position.source).toBe("site");
    expect(row.location_name).toBe("Garner");
  });
  it("one row per person, GPS winning over the site, and still counted with no position at all", () => {
    const rows = onSiteNow([entry({ personnel_id: "w1", last_location_lat: 28, last_location_lng: -81 })], [stay()], [site()], {}, {}, now);
    expect(rows).toHaveLength(1);
    expect(rows[0].position).toEqual({ lat: 28, lng: -81, source: "gps" });
    expect(onSiteNow([entry()], [], [], {}, {}, now)[0].position).toBe(null);
  });
  it("a sign-in left open for more than 18 hours is not on site now", () => {
    expect(onSiteNow([], [stay({ in_at: "2026-12-13T12:00:00Z" })], [site()], {}, {}, now)).toEqual([]);
  });
});

describe("layers and project filter", () => {
  const data = { onSite: [{ key: "onsite:w9", project_id: "p1", position: { lat: 27.75, lng: -80.4, source: "site" } }, { key: "onsite:w8", project_id: "p2", position: { lat: 40, lng: -100, source: "gps" } }], personnel: [worker(), worker({ id: "far", home_lat: 45, home_lng: -120 }), worker({ id: "none", home_lat: null, home_lng: null })], applicants: [applicant()] };
  it("draws only the layers switched on, and nobody without a position", () => {
    expect(peopleFeatures(ALL_LAYERS, data).features.map((f) => f.properties.key).sort()).toEqual(["applicant:a1", "onsite:w8", "onsite:w9", "personnel:far", "personnel:w1"]);
    expect(peopleFeatures({ ...ALL_LAYERS, personnel: false, applicants: false }, data).features.map((f) => f.properties.kind)).toEqual(["onsite", "onsite"]);
    expect(peopleFeatures({ sites: true, onsite: false, personnel: false, applicants: false }, data).features).toEqual([]);
  });
  it("a project shows only its own sites, its crews and the workers around those sites", () => {
    const sites = [site(), site({ id: "s2", project_id: "p2", lat: 40, lng: -100 })];
    expect(projectScope("p1", sites).sites.map((s) => s.id)).toEqual(["s1"]);
    expect(projectScope(null, sites).sites).toHaveLength(2);
    expect(peopleFeatures(ALL_LAYERS, data, "p1", sites).features.map((f) => f.properties.key).sort()).toEqual(["applicant:a1", "onsite:w9", "personnel:w1"]);
  });
  it("counts positions, pending look-ups and people with no address", () => {
    expect(positionCounts([worker(), worker({ home_lat: null }), worker({ home_lat: null, is_geocodable: false })])).toEqual({ placed: 1, total: 3, pending: 1, noAddress: 1 });
  });
});

describe("Nearby workers", () => {
  const at = { lat: 27.75, lng: -80.4 };
  it("measures miles", () => {
    expect(Math.round(milesBetween({ lat: 27.75, lng: -80.4 }, { lat: 28.75, lng: -80.4 }))).toBe(69);
  });
  it("lists active personnel and applicants inside the radius, closest first", () => {
    const rows = nearbyWorkers(at, 25, [worker(), worker({ id: "w2", home_lat: 29.5 }), worker({ id: "off", status: "inactive" })], [applicant(), applicant({ id: "a2", home_lat: 27.76 })]);
    expect(rows.map((r) => r.key)).toEqual(["applicant:a2", "personnel:w1", "applicant:a1"]);
    expect(nearbyWorkers(at, 100, [worker()], [applicant({ home_lat: 28.75 })]).map((r) => r.key)).toEqual(["personnel:w1", "applicant:a1"]);
    expect(nearbyWorkers(at, 50, [], [applicant({ home_lat: 28.75 })])).toEqual([]);
  });
  it("leaves out do-not-rehire people, rejected applicants and applicants who already have a personnel record", () => {
    const rows = nearbyWorkers(at, 100,
      [worker({ applicant_id: "a1" }), worker({ id: "dnh", status: "do_not_hire" }), worker({ id: "flag", applicant_id: "a3" })],
      [applicant(), applicant({ id: "a2", do_not_rehire: true }), applicant({ id: "a3", do_not_rehire: true }), applicant({ id: "a4", status: "rejected" })]);
    expect(rows.map((r) => r.key)).toEqual(["personnel:w1"]);
    expect(rows[0].availability_status).toBe("available");
    expect(rows[0].rating).toBe(4.5);
  });
  it("the craft filter keeps only people tagged with that craft", () => {
    const crafts = new Map([["a1", new Set(["roofing"])], ["a5", new Set(["welding"])]]);
    const rows = nearbyWorkers(at, 100, [worker({ applicant_id: "a5" }), worker({ id: "w3" })], [applicant()], { craft: "roofing", craftsByApplicant: crafts });
    expect(rows.map((r) => r.key)).toEqual(["applicant:a1"]);
  });
});

describe("one shared map", () => {
  const ops = read("components/maps/OpsMap.tsx");
  it("the Event map and the Staffing Map both draw through OpsMap, which owns the token, style, resize and error handling", () => {
    expect(read("components/project-hub/EventOverview.tsx")).toContain("<OpsMap");
    expect(read("components/staffing/StaffingMap.tsx")).toContain("<OpsMap");
    expect(ops).toContain("'event-map-token'");
    expect(ops).toContain("mapbox://styles/mapbox/streets-v12");
    expect(ops).toContain("ResizeObserver");
    expect(ops).toContain("m.on('error'");
    expect(read("components/project-hub/EventOverview.tsx")).not.toContain("new mapboxgl");
  });
  it("people are one clustered source updated in place, never one marker per person or a pulsing dot", () => {
    expect(ops).toContain("cluster: true");
    expect(ops).toContain("setData(");
    const screen = read("components/staffing/StaffingMap.tsx");
    for (const src of [ops, screen]) expect(src).not.toContain("animate-ping");
    expect(screen).not.toContain("mapboxgl.Marker");
    expect(fs.existsSync(path.resolve(__dirname, "../components/staffing/PersonnelApplicantMap.tsx"))).toBe(false);
  });
  it("the map library is still loaded only when a map is drawn", () => {
    expect(ops).toContain("import('mapbox-gl')");
    expect(ops).not.toMatch(/^import mapboxgl from/m);
  });
});
