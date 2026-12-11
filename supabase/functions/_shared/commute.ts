// Commute logging as the worker sees it (no I/O). One neutral permission question, asked once per assignment:
// allowed = one location point at each tap (leaving and arriving, going and coming back); not allowed = times only.
// Nothing here, and nothing a worker receives, says anything about pay, thresholds or review: that is office-only.
export const COMMUTE_CONSENT_VERSION = 'commute-v2-2026-12';

/** Ask only when the person has not allowed it and has not said no on this assignment. */
export const commuteAsk = (o: { allowed: boolean; declinedAt?: string | null }) => !o.allowed && !o.declinedAt;
/** A location point is kept only when the worker allowed commute logging; otherwise the time alone is recorded. */
export const commutePoint = <T>(allowed: boolean, pos: T | null): T | null => (allowed ? pos : null);

/** "I've arrived" always takes one reading for the on-site check (owner rule: it belongs to arriving, not to commute
 *  logging). The arrival record keeps the result and the accuracy for everyone; the coordinates themselves only when
 *  the worker allowed commute logging. A commute trip never gets the point of someone who said no (`commutePoint`). */
export function arrivalReading(allowed: boolean, pos: { lat: number; lng: number } | null, accuracy: number | null | undefined, fence: { inside: boolean | null; distance: number | null }) {
  const kept = commutePoint(allowed, pos);
  return { arrived_lat: kept?.lat ?? null, arrived_lng: kept?.lng ?? null, arrived_accuracy_m: pos ? accuracy ?? null : null, in_geofence: fence.inside, distance_m: fence.distance };
}

export type WorkerTrip = { id: string; work_date: string; direction: 'to_work' | 'from_work'; departed_at: string; ended_at: string | null; minutes: number | null; open: boolean; location?: { name: string } | null };
/** The worker's own view of a trip: when they left, when they arrived and how long. Never a status, approval or pay field. */
// deno-lint-ignore no-explicit-any
export function workerTrip(t: Record<string, any>): WorkerTrip {
  return { id: t.id, work_date: t.work_date, direction: t.direction, departed_at: t.departed_at, ended_at: t.ended_at ?? null, minutes: t.minutes ?? null, open: t.status === 'open',
    ...(t.location?.name ? { location: { name: String(t.location.name) } } : {}) };
}
export const durationLabel = (min: number | null | undefined) => min == null ? '' : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
