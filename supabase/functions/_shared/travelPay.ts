// Travel time rules (no I/O), office side only: workers never see any of this (their side is commute.ts).
// Every commute is logged as times; a trip becomes a Travel line for staff only where a rule is on and the home
// estimate is over the threshold. It starts as Pending and counts for pay only after staff approve it.
import { distanceM, driveMinutes, type Point } from './arrival.ts';

export const TRAVEL_CONSENT_VERSION = 'travel-v1-2026-12';
export const AUTO_CLOSE_MS = 4 * 3600_000;          // a trip with no end closes itself after 4 hours, flagged, never paid automatically
export const OVER_ESTIMATE = 1.5;                    // logged time above 1.5x the estimate is flagged
export const HOME_RADIUS_M = 10 * 1609.344;          // home-end point further than about 10 miles from the home address is flagged
export const RETURN_AFTER_OUT_MS = 6 * 3600_000;     // "Heading home?" is offered for 6 hours after clock-out
export const TRIP_MAX_MIN = 600;

export type Rule = { scope: 'company' | 'project' | 'location'; project_id?: string | null; location_id?: string | null; enabled: boolean;
  threshold_minutes: number; pay_basis: 'over_threshold' | 'full'; rate_source: 'own' | 'travel'; travel_rate?: number | null; daily_cap_hours?: number | null };

/** The rule for a site: its own override first, then its project's, then the company rule. Null when travel pay is off there. */
export function resolveRule(rules: Rule[], site: { locationId: string; projectId?: string | null }): Rule | null {
  const r = rules.find((x) => x.scope === 'location' && x.location_id === site.locationId)
    ?? rules.find((x) => x.scope === 'project' && !!site.projectId && x.project_id === site.projectId)
    ?? rules.find((x) => x.scope === 'company');
  return r && r.enabled ? r : null;
}
const isPoint = (p?: { lat?: number | null; lng?: number | null } | null): p is Point => !!p && typeof p.lat === 'number' && typeof p.lng === 'number';
/** One-way commute estimate from the home address (straight line x 1.3 at 45 mph). Null when home or site has no coordinates. */
export function homeEstimate(home: { lat?: number | null; lng?: number | null } | null | undefined, site: { lat?: number | null; lng?: number | null }): number | null {
  return isPoint(home) && isPoint(site) ? driveMinutes(home, site) : null;
}
/** A trip is a Travel line for staff only where travel time is on and the estimate from home is over the threshold. */
export const eligible = (rule: Rule | null, estimateMin: number | null) => !!rule && estimateMin != null && estimateMin > rule.threshold_minutes;

export type TripFlag = 'over_estimate' | 'far_from_home' | 'overlaps_clock' | 'no_end' | 'no_location';
export const FLAG_LABEL: Record<TripFlag, string> = { over_estimate: 'Over 1.5× the estimate', far_from_home: 'Over 10 miles from home address', overlaps_clock: 'Overlaps clocked-in time', no_end: 'No trip end', no_location: 'Missing location point' };
/** Why a trip needs a closer look. The home-end point is where they left from (to work) or where they said "I'm home" (from work). */
export function tripFlags(t: { direction: 'to_work' | 'from_work'; departedAt: number; endedAt: number | null; autoClosed?: boolean; estimateMin: number | null;
  departed: Partial<Point> | null; ended: Partial<Point> | null; home: Partial<Point> | null; punches: { in: number; out: number | null }[] }): TripFlag[] {
  const flags: TripFlag[] = [];
  const end = t.autoClosed ? null : t.endedAt;
  if (end == null) flags.push('no_end');
  else if (t.estimateMin != null && (end - t.departedAt) / 60_000 > t.estimateMin * OVER_ESTIMATE) flags.push('over_estimate');
  const homeEnd = t.direction === 'to_work' ? t.departed : t.ended;
  if (isPoint(homeEnd) && isPoint(t.home) && distanceM(homeEnd, t.home) > HOME_RADIUS_M) flags.push('far_from_home');
  const until = end ?? t.departedAt + AUTO_CLOSE_MS;
  if (t.punches.some((p) => p.in < until && (p.out ?? Number.POSITIVE_INFINITY) > t.departedAt)) flags.push('overlaps_clock');
  if (!isPoint(t.departed) || (end != null && !isPoint(t.ended))) flags.push('no_location');
  return flags;
}
/** Logged minutes of a finished trip; null when it has no end or is not a plausible drive. */
export function tripMinutes(departedAt: number, endedAt: number | null): number | null {
  if (endedAt == null) return null;
  const m = Math.round((endedAt - departedAt) / 60_000);
  return m >= 1 && m <= TRIP_MAX_MIN ? m : null;
}
/** Minutes that count for pay once staff approve: over the threshold or the full time, then the daily cap across both directions. */
export function payableMinutes(o: { approvedMin: number; rule: Pick<Rule, 'pay_basis' | 'threshold_minutes' | 'daily_cap_hours'>; alreadyPayableToday: number }): number {
  const base = o.rule.pay_basis === 'full' ? o.approvedMin : Math.max(0, o.approvedMin - o.rule.threshold_minutes);
  if (o.rule.daily_cap_hours == null) return base;
  return Math.max(0, Math.min(base, Math.round(o.rule.daily_cap_hours * 60) - o.alreadyPayableToday));
}
/** The hourly rate travel is paid at: the person's own rate, or the separate travel rate. Null when none is set (nothing can be approved). */
export function travelRate(rule: Pick<Rule, 'rate_source' | 'travel_rate'>, person: { pay_rate?: number | null; hourly_rate?: number | null }): number | null {
  const r = rule.rate_source === 'travel' ? rule.travel_rate : (person.pay_rate || person.hourly_rate);
  return r != null && Number(r) > 0 ? Number(r) : null;
}
export const payAmount = (payableMin: number, rate: number) => Math.round((payableMin / 60) * rate * 100) / 100;
/** "Heading home" after clock-out: the commute question was answered (`on`), not clocked in now, and a clock-out in the last 6 hours. */
export function returnAllowed(o: { on: boolean; clockedIn: boolean; lastOutAt: number | null; arrivedAt: number | null; hasReturn: boolean }, now: number): boolean {
  if (!o.on || o.clockedIn || o.hasReturn) return false;
  if (o.lastOutAt != null) return now >= o.lastOutAt && now - o.lastOutAt <= RETURN_AFTER_OUT_MS;
  // A site where nobody punches (staff enter the times): offered from 4 hours after today's arrival, for the rest of that day.
  return o.arrivedAt != null && now - o.arrivedAt >= 4 * 3600_000 && now - o.arrivedAt <= 18 * 3600_000;
}
export const hoursLabel = (min: number | null | undefined) => min == null ? '-' : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
