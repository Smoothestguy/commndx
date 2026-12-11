// Day-one arrival rules (no I/O), shared by the worker's arrival link, the server and the site roster.
// No live tracking and no routing: the only location read is the one taken when the person presses "I've arrived".
// An arrival is a record that the person reached the site. It is never a clock-in and never starts paid time.
import { dayAt, midnightAt } from './reconciliation.ts';

/** "I've arrived" and "On my way" stay open this long around the report time. */
export const AFTER_REPORT_MS = 24 * 3600_000;
export const OMW_BEFORE_MS = 12 * 3600_000, OMW_AFTER_MS = 6 * 3600_000, OMW_MAX_MINUTES = 600;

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

/** "I've arrived" opens at midnight (site time) on the report day and stays for a day after the report time. Unknown report time: always. */
export function arrivalAllowed(reportAt: string | null | undefined, zone: string, now: number): 'ok' | 'too_early' | 'too_late' {
  const report = reportAt ? Date.parse(reportAt) : NaN;
  if (!Number.isFinite(report)) return 'ok';
  const opens = midnightAt(dayAt(new Date(report).toISOString(), zone), zone);
  return now < opens ? 'too_early' : now > report + AFTER_REPORT_MS ? 'too_late' : 'ok';
}

/** "On my way" (the worker types when they expect to arrive): after "I'm coming" on a check-in site, or once an
 *  arrival link was sent on a site without check-in; from 12 hours before to 6 hours after the start. */
export function onMyWayAllowed(o: { checkinStatus: string | null; startAt: string | null; reportAt: string | null; hasArrival: boolean; arrived: boolean }, now: number): 'ok' | 'not_available' | 'too_early' {
  if (o.arrived) return 'not_available';
  let at: number;
  if (o.checkinStatus) { if (!['checked_in', 'kept', 'not_required'].includes(o.checkinStatus)) return 'not_available'; at = Date.parse(o.startAt ?? ''); }
  else if (o.hasArrival) { if (!o.reportAt) return 'ok'; at = Date.parse(o.reportAt); }
  else return 'not_available';
  return Number.isFinite(at) && (now < at - OMW_BEFORE_MS || now > at + OMW_AFTER_MS) ? 'too_early' : 'ok';
}
/** Minutes from now until the clock time the worker typed ("06:50", site time). Null when unreadable or more than 10 hours away. */
export function etaMinutesFromClock(hhmm: string, zone: string, now: number): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const p = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
  const n = (k: string) => Number(p.find((x) => x.type === k)?.value ?? 0);
  const diff = ((+m[1] * 60 + +m[2]) - (n('hour') * 60 + n('minute')) + 1440) % 1440;
  return diff > OMW_MAX_MINUTES ? null : diff;
}

/** Turn-by-turn links with the destination inside the link, so the page never prints the address. */
export function routeUrls(dest: { lat?: number | null; lng?: number | null; address?: string | null }): { google: string; apple: string } | null {
  const to = dest.lat != null && dest.lng != null ? `${dest.lat},${dest.lng}` : (dest.address ?? '').trim();
  if (!to) return null;
  const q = encodeURIComponent(to);
  return { google: `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`, apple: `https://maps.apple.com/?daddr=${q}&dirflg=d` };
}

export const clockLabel = (at: string | number, zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date(at));

export type ArrivalRow = { report_at: string | null; eta_at: string | null; arrived_at: string | null; in_geofence: boolean | null; needs_review: boolean };
export type ArrivalKey = 'arrived' | 'arrived_off_site' | 'on_way' | 'late' | 'not_started';
/** The one line staff see on the roster. The ETA is the time the worker typed; nothing is tracked or calculated. */
export function arrivalStatus(r: ArrivalRow, zone: string): { key: ArrivalKey; label: string } {
  if (r.arrived_at) {
    const at = clockLabel(r.arrived_at, zone);
    if (r.in_geofence === false || (r.in_geofence == null && r.needs_review)) return { key: 'arrived_off_site', label: `Arrived ${at} (off site: review)` };
    return { key: 'arrived', label: `Arrived ${at} ✓` };
  }
  if (r.eta_at) return { key: r.report_at && Date.parse(r.eta_at) > Date.parse(r.report_at) ? 'late' : 'on_way', label: `On my way · ETA ${clockLabel(r.eta_at, zone)}` };
  return { key: 'not_started', label: 'Not started' };
}

/** The report time for someone joining a job that already started: their next shift start. */
export function nextReportAt(startAt: number | null, shiftToday: number, shiftTomorrow: number, now: number): number {
  if (startAt != null && startAt > now) return startAt;
  return shiftToday > now ? shiftToday : shiftTomorrow;
}
