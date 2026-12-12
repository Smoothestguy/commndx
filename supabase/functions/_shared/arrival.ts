// Day-one arrival rules (no I/O), shared by the worker's arrival link, the server and the site roster.
// No live tracking and no routing service: two location points at most, one when the person taps "Start route"
// (if they allow it) and one when they press "I've arrived". The ETA is an estimate the worker can adjust.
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

export const MAP_APPS = ['google', 'apple', 'waze'] as const;
export type MapApp = typeof MAP_APPS[number];
export const MAP_APP_LABEL: Record<MapApp, string> = { google: 'Google Maps', apple: 'Apple Maps', waze: 'Waze' };
/** Turn-by-turn links with the destination inside the link, so the page never prints the address. */
export function routeUrls(dest: { lat?: number | null; lng?: number | null; address?: string | null }): Record<MapApp, string> | null {
  const point = dest.lat != null && dest.lng != null;
  const to = point ? `${dest.lat},${dest.lng}` : (dest.address ?? '').trim();
  if (!to) return null;
  const q = encodeURIComponent(to);
  return { google: `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`, apple: `https://maps.apple.com/?daddr=${q}&dirflg=d`,
    waze: `https://waze.com/ul?${point ? 'll' : 'q'}=${q}&navigate=yes` };
}

/** Road distance is taken as the straight line x 1.3, driven at 45 mph. No routing service is asked. */
export const ROAD_FACTOR = 1.3, SPEED_MPH = 45;
export const LEAVE_BUFFER_MIN = 15, REMIND_BEFORE_MIN = 15, NOT_LEFT_AFTER_MIN = 15, ETA_STEP_MIN = 5, COMMUTE_MAX_MIN = 600;
export function driveMinutes(from: Point, to: Point): number {
  return Math.max(1, Math.ceil((distanceM(from, to) * ROAD_FACTOR) / (SPEED_MPH * 1609.344 / 60)));
}
const isPoint = (p?: { lat?: number | null; lng?: number | null } | null): p is Point => !!p && typeof p.lat === 'number' && typeof p.lng === 'number';
/** Commute in minutes: the saved one from a previous trip first, then from where they are, then from home. Null when nothing is known. */
export function estimateCommute(o: { saved?: number | null; from?: { lat?: number | null; lng?: number | null } | null; home?: { lat?: number | null; lng?: number | null } | null; site: { lat?: number | null; lng?: number | null } }): { minutes: number; source: 'commute' | 'gps' | 'home' } | null {
  if (o.saved != null && o.saved > 0 && o.saved <= COMMUTE_MAX_MIN) return { minutes: o.saved, source: 'commute' };
  if (!isPoint(o.site)) return null;
  if (isPoint(o.from)) return { minutes: driveMinutes(o.from, o.site), source: 'gps' };
  if (isPoint(o.home)) { const m = driveMinutes(o.home, o.site); return m <= COMMUTE_MAX_MIN ? { minutes: m, source: 'home' } : null; }
  return null;
}
/** Leave-by = report time - commute - 15 minutes. */
export const leaveByAt = (reportAt: number, commuteMin: number) => reportAt - (commuteMin + LEAVE_BUFFER_MIN) * 60_000;
/** The one leave-by reminder goes out from 15 minutes before leave-by until 15 minutes after it, never after the report time. */
export function leaveReminderDue(o: { leaveBy: number; reportAt: number; departed: boolean; arrived: boolean; sent: boolean }, now: number): boolean {
  return !o.departed && !o.arrived && !o.sent && now >= o.leaveBy - REMIND_BEFORE_MIN * 60_000 && now < o.leaveBy + NOT_LEFT_AFTER_MIN * 60_000 && now < o.reportAt;
}
/** The shift a trip belongs to: the first day's report time until 6 hours after it, then today's shift, then tomorrow's. */
export function currentTrip(firstReportAt: number | null, shiftToday: number, shiftTomorrow: number, now: number): number {
  if (firstReportAt != null && now <= firstReportAt + OMW_AFTER_MS) return firstReportAt;
  return now <= shiftToday + OMW_AFTER_MS ? shiftToday : shiftTomorrow;
}
/** Commute = arrival - departure, kept only when it is a plausible drive. */
export function commuteFromTrip(departedAt: string | null | undefined, arrivedAt: string | number): number | null {
  if (!departedAt) return null;
  const m = Math.round(((typeof arrivedAt === 'number' ? arrivedAt : Date.parse(arrivedAt)) - Date.parse(departedAt)) / 60_000);
  return m >= 1 && m <= COMMUTE_MAX_MIN ? m : null;
}
/** The worker may move the ETA, but only between leaving and 10 hours later. */
export function clampEta(etaAt: number, departedAt: number): number { return Math.min(Math.max(etaAt, departedAt), departedAt + COMMUTE_MAX_MIN * 60_000); }
export const isLate = (etaAt: string | null | undefined, reportAt: string | null | undefined) => !!etaAt && !!reportAt && Date.parse(etaAt) > Date.parse(reportAt);

export const clockLabel = (at: string | number, zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date(at));

export type ArrivalRow = { report_at: string | null; eta_at: string | null; arrived_at: string | null; in_geofence: boolean | null; needs_review: boolean; departed_at?: string | null; leave_by_at?: string | null };
export type ArrivalKey = 'arrived' | 'arrived_off_site' | 'left' | 'late' | 'not_left' | 'not_started';
/** The one line staff see on the roster. `late` is shown in red, `not_left` in amber (staff call; no more texts). */
export function arrivalStatus(r: ArrivalRow, zone: string, now: number): { key: ArrivalKey; label: string } {
  if (r.arrived_at) {
    const at = clockLabel(r.arrived_at, zone);
    if (r.in_geofence === false || (r.in_geofence == null && r.needs_review)) return { key: 'arrived_off_site', label: `Arrived ${at} (off site: review)` };
    return { key: 'arrived', label: `Arrived ${at} ✓` };
  }
  const eta = r.eta_at ? ` · ETA ${clockLabel(r.eta_at, zone)}` : '';
  if (isLate(r.eta_at, r.report_at)) return { key: 'late', label: `Running late${eta}` };
  if (r.departed_at) return { key: 'left', label: `Left ${clockLabel(r.departed_at, zone)}${eta}` };
  if (r.eta_at) return { key: 'left', label: `On my way${eta}` }; // typed on the assignment page, no departure recorded
  const report = r.report_at ? Date.parse(r.report_at) : NaN;
  if (r.leave_by_at && now >= Date.parse(r.leave_by_at) + NOT_LEFT_AFTER_MIN * 60_000 && (!Number.isFinite(report) || now <= report + OMW_AFTER_MS)) return { key: 'not_left', label: 'Not left yet' };
  return { key: 'not_started', label: 'Not started' };
}

/** The report time for someone joining a job that already started: their next shift start. */
export function nextReportAt(startAt: number | null, shiftToday: number, shiftTomorrow: number, now: number): number {
  if (startAt != null && startAt > now) return startAt;
  return shiftToday > now ? shiftToday : shiftTomorrow;
}

/** Subcontractor/agency workers (owner rule, Dec 12 2026): location check-in is required. They must have answered
 *  "Allow", and "Start route" and "I've arrived" each need a GPS point. Our own direct hires stay optional. Staff
 *  "Mark on site" on the roster is the fallback. Still one point per tap, never continuous. */
export const LOCATION_REQUIRED_VERSION = 'agency-mobe-v1-2026-12';
export const locationRequired = (kind: string | null | undefined) => kind === 'agency';
export function locationGate(required: boolean, allowed: boolean, hasPoint: boolean): null | 'location_answer_required' | 'location_required' {
  if (!required) return null;
  if (!allowed) return 'location_answer_required';
  return hasPoint ? null : 'location_required';
}
