// Day-one arrival rules (no I/O), shared by the worker's arrival link, the server and the site roster.
// An arrival is a record that the person reached the site. It is never a clock-in and never starts paid time.
import { dayAt, midnightAt } from './reconciliation.ts';

export const LOCATION_CONSENT_VERSION = 'loc-v1-2026-12';
/** Location sharing stops 2 hours after the report time. */
export const TRACK_AFTER_REPORT_MS = 2 * 3600_000;
/** The drive time is asked from the maps provider at most this often per person. */
export const ETA_REFRESH_MS = 120_000;
export const POSITION_MIN_GAP_MS = 15_000;
/** A position older than this no longer counts as "on the way". */
export const POSITION_FRESH_MS = 10 * 60_000;

export type Point = { lat: number; lng: number };
export function distanceM(a: Point, b: Point): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
/** Same test the site punch uses: within the site's radius of its coordinates. No coordinates means no geofence. */
export function fence(site: { lat?: number | null; lng?: number | null; geofence_radius_m?: number | null }, pos: Point | null): { has: boolean; inside: boolean | null; distance: number | null } {
  if (site.lat == null || site.lng == null) return { has: false, inside: null, distance: null };
  if (!pos) return { has: true, inside: null, distance: null };
  const distance = distanceM({ lat: site.lat, lng: site.lng }, pos);
  return { has: true, inside: distance <= (site.geofence_radius_m ?? 150), distance };
}

/** Sharing runs only on the report day (site time), and ends 2 hours after the report time. */
export function trackingWindow(reportAt: string | null | undefined, zone: string, now: number): { open: boolean; startsAt: number | null; endsAt: number | null } {
  const report = reportAt ? Date.parse(reportAt) : NaN;
  if (!Number.isFinite(report)) return { open: false, startsAt: null, endsAt: null };
  const startsAt = midnightAt(dayAt(new Date(report).toISOString(), zone), zone), endsAt = report + TRACK_AFTER_REPORT_MS;
  return { open: now >= startsAt && now <= endsAt, startsAt, endsAt };
}
/** "I've arrived" opens on the report day and stays for a day after the report time. Unknown report time: always. */
export function arrivalAllowed(reportAt: string | null | undefined, zone: string, now: number): 'ok' | 'too_early' | 'too_late' {
  const w = trackingWindow(reportAt, zone, now);
  if (w.startsAt == null) return 'ok';
  return now < w.startsAt ? 'too_early' : now > Date.parse(reportAt!) + 24 * 3600_000 ? 'too_late' : 'ok';
}

/** Turn-by-turn links with the destination inside the link, so the page never prints the address. */
export function routeUrls(dest: { lat?: number | null; lng?: number | null; address?: string | null }): { google: string; apple: string } | null {
  const to = dest.lat != null && dest.lng != null ? `${dest.lat},${dest.lng}` : (dest.address ?? '').trim();
  if (!to) return null;
  const q = encodeURIComponent(to);
  return { google: `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`, apple: `https://maps.apple.com/?daddr=${q}&dirflg=d` };
}

export const clockLabel = (at: string | number, zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date(at));

export type ArrivalRow = {
  report_at: string | null; share_consent_at: string | null; last_position_at: string | null; eta_at: string | null;
  arrived_at: string | null; in_geofence: boolean | null; needs_review: boolean;
};
export type ArrivalKey = 'arrived' | 'arrived_off_site' | 'on_way' | 'late' | 'not_started';
/** The one line staff see on the roster. */
export function arrivalStatus(r: ArrivalRow, now: number, zone: string): { key: ArrivalKey; label: string } {
  if (r.arrived_at) {
    const at = clockLabel(r.arrived_at, zone);
    if (r.in_geofence === false || (r.in_geofence == null && r.needs_review)) return { key: 'arrived_off_site', label: `Arrived ${at} (off site: review)` };
    return { key: 'arrived', label: `Arrived ${at} ✓${r.in_geofence ? ' (in geofence)' : ''}` };
  }
  const fresh = !!r.share_consent_at && !!r.last_position_at && now - Date.parse(r.last_position_at) <= POSITION_FRESH_MS;
  if (fresh && r.eta_at) {
    const late = !!r.report_at && Date.parse(r.eta_at) > Date.parse(r.report_at);
    return late ? { key: 'late', label: `Running late · ETA ${clockLabel(r.eta_at, zone)}` } : { key: 'on_way', label: `On the way · ETA ${clockLabel(r.eta_at, zone)}` };
  }
  if (fresh) return { key: 'on_way', label: 'On the way' };
  return { key: 'not_started', label: 'Not started' };
}

/** The report time for someone joining a job that already started: their next shift start. */
export function nextReportAt(startAt: number | null, shiftToday: number, shiftTomorrow: number, now: number): number {
  if (startAt != null && startAt > now) return startAt;
  return shiftToday > now ? shiftToday : shiftTomorrow;
}
