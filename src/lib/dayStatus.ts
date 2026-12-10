// Daily confirmation list: ONE status per person per day, derived only from records that already exist.
// There is no separate "status" table — see the mapping in src/AGENTS.md:
//   Assigned        location_assignments period covering the day
//   Confirmed       assignment_confirmations.received_at (the worker tapped the link in the assignment text)
//   Can't make it   assignment_confirmations.declined_at
//   On site         a stay (visit_personnel) that started that local day, or a site-sheet presence signature
//                   auto   = worker's own punch / kiosk / geofence check-in
//                   manual = staff added it (checked_in_by set, or manual_time_override)
//   Day off / Other site / No-show   location_day_resolutions.reason
//   Not confirmed   none of the above
export type DayStatus = "not_confirmed" | "cant_make_it" | "confirmed" | "on_site" | "day_off" | "other_site" | "no_show";
export type Resolution = "day_off" | "other_site" | "no_show";
export type LinkStatus = "sent" | "opened" | "confirmed" | "declined";

export const DAY_STATUS_LABEL: Record<DayStatus, string> = {
  not_confirmed: "Not confirmed", cant_make_it: "Can't make it", confirmed: "Confirmed", on_site: "On site",
  day_off: "Day off", other_site: "Other site", no_show: "No-show",
};

/** List order: who still needs a decision first, settled people last. */
export const DAY_GROUPS: { key: string; label: string; statuses: DayStatus[] }[] = [
  { key: "not_confirmed", label: "Not confirmed", statuses: ["not_confirmed"] },
  { key: "cant_make_it", label: "Can't make it", statuses: ["cant_make_it"] },
  { key: "confirmed", label: "Confirmed", statuses: ["confirmed"] },
  { key: "on_site", label: "On site", statuses: ["on_site"] },
  { key: "away", label: "Day off / Other site", statuses: ["day_off", "other_site"] },
  { key: "no_show", label: "No-show", statuses: ["no_show"] },
];

/** Being on site always wins; then the staff day mark; then what the worker said through the link. */
export function dayStatusOf(p: { hasStay: boolean; presenceSigned?: boolean; resolution?: Resolution | null; link?: LinkStatus | null }): DayStatus {
  if (p.hasStay || p.presenceSigned) return "on_site";
  if (p.resolution) return p.resolution;
  if (p.link === "declined") return "cant_make_it";
  if (p.link === "confirmed") return "confirmed";
  return "not_confirmed";
}

export type OnSiteSource = { kind: "auto" | "manual"; how: "clock_in" | "geofence" | "site_sheet" | "staff" };
/** How "On site" was set. Staff-entered stays are manual; everything the worker did themself is auto. */
export function onSiteSource(stay: { checked_in_by?: string | null; manual_time_override?: boolean | null; in_geofence?: boolean | null } | null | undefined, presenceSigned = false): OnSiteSource | null {
  if (stay) {
    if (stay.checked_in_by || stay.manual_time_override) return { kind: "manual", how: "staff" };
    return { kind: "auto", how: stay.in_geofence ? "geofence" : "clock_in" };
  }
  return presenceSigned ? { kind: "auto", how: "site_sheet" } : null;
}

/** "Auto — clocked in 0658 · geofence" / "Manual — Jaime 0710" / "Auto — signed site sheet". Times are four-digit site time. */
export function howSetText(src: OnSiteSource | null, o: { time?: string; by?: string | null; at?: string }): string {
  if (!src) return "";
  if (src.kind === "manual") return `Manual — ${[o.by || "staff", o.at].filter(Boolean).join(" ")}`;
  if (src.how === "site_sheet") return "Auto — signed site sheet";
  return `Auto — clocked in${o.time ? ` ${o.time}` : ""}${src.how === "geofence" ? " · geofence" : ""}`;
}

export interface DaySummary { assigned: number; confirmed: number; onSite: number; auto: number; manual: number; notConfirmed: number; cantMakeIt: number; noShow: number }
/**
 * Top bar numbers. Assigned = people on the roster that day (someone who said "can't make it" and was removed is
 * not assigned). Confirmed counts everyone who confirmed through the link, including those now on site.
 */
export function daySummary(rows: { status: DayStatus; link?: LinkStatus | null; source?: OnSiteSource | null; onRoster: boolean }[]): DaySummary {
  const s: DaySummary = { assigned: 0, confirmed: 0, onSite: 0, auto: 0, manual: 0, notConfirmed: 0, cantMakeIt: 0, noShow: 0 };
  for (const r of rows) {
    if (r.onRoster) s.assigned++;
    if (r.link === "confirmed" && r.status !== "cant_make_it") s.confirmed++;
    if (r.status === "on_site") { s.onSite++; if (r.source?.kind === "manual") s.manual++; else s.auto++; }
    if (r.status === "not_confirmed") s.notConfirmed++;
    if (r.status === "cant_make_it") s.cantMakeIt++;
    if (r.status === "no_show") s.noShow++;
  }
  return s;
}

/** A declined link belongs to the day the person was due (report day), else the day they declined. */
export function declinedOnDay(c: { report_at?: string | null; declined_at?: string | null }, day: string, localDay: (iso: string) => string): boolean {
  if (!c.declined_at) return false;
  return localDay(c.report_at || c.declined_at) === day;
}
