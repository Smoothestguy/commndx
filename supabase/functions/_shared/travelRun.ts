// Commute and travel time I/O shared by the arrival link, the punch page hint, the staff action and the scheduled run.
// Office rules are in travelPay.ts, the worker's side in commute.ts. A trip is two taps: leaving and arriving (one point each, nothing in between).
// Trips are kept apart from visits, punches and time entries; nothing here pays anyone automatically.
import { sha256Hex } from './applyShortcuts.ts';
import { confirmToken } from './checkinRun.ts';
import { COMMUTE_CONSENT_VERSION, commuteAsk, commutePoint, workerTrip } from './commute.ts';
import { AUTO_CLOSE_MS, eligible, homeEstimate, resolveRule, returnAllowed, tripFlags, tripMinutes, type Rule } from './travelPay.ts';
import { commuteApplies, personKind } from './recruitingGate.ts';

// deno-lint-ignore no-explicit-any
type Db = any; type Row = Record<string, any>;
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
export const TRIP_WORKER = 'id,work_date,direction,departed_at,ended_at,minutes,status,location_id'; // status only to tell an open trip; it is not sent to the worker

/** The travel time rule in force at a site (site override, project override, company), or null when it is off there. */
export async function loadRule(db: Db, loc: Row): Promise<Rule | null> {
  const rows = must(await db.from('travel_pay_rules').select('scope,project_id,location_id,enabled,threshold_minutes,pay_basis,rate_source,travel_rate,daily_cap_hours')) as Rule[];
  return resolveRule(rows, { locationId: loc.id, projectId: loc.project_id });
}
/** Clock periods of this person around a trip, at any site (for the overlap flag and the "clocked in now" test). */
async function punches(db: Db, personnelId: string, from: number): Promise<{ in: number; out: number | null; location_id: string }[]> {
  const rows = must(await db.from('personnel_location_trail').select('in_at,out_at,location_id').eq('personnel_id', personnelId).gte('in_at', new Date(from - 36 * 3600_000).toISOString())) as Row[];
  return rows.filter((r) => r.in_at).map((r) => ({ in: Date.parse(r.in_at), out: r.out_at ? Date.parse(r.out_at) : null, location_id: r.location_id }));
}

/** What the worker's page needs: whether to ask the commute question, their answer, the return-trip state and their own
 *  recent commute times. Nothing about thresholds, review or pay leaves here. */
export async function travelState(db: Db, o: { person: Row; loc: Row; assignmentId: string; declinedAt: string | null; arrivedAt: string | null; now: number }) {
  // Commute logging is for our contract labor only: agency, customer and office people are never asked and nothing is logged.
  if (!commuteApplies(await personKind(db, o.person.id))) return null;
  const on = !!o.person.travel_tracking;
  const ask = commuteAsk({ allowed: on, declinedAt: o.declinedAt });
  const trips = must(await db.from('travel_trips').select(TRIP_WORKER).eq('personnel_id', o.person.id).order('departed_at', { ascending: false }).limit(10)) as Row[];
  // A trip left open for more than 4 hours is no longer finishable by the worker: the scheduled run closes it.
  const open = trips.find((t) => t.direction === 'from_work' && t.status === 'open' && t.location_id === o.loc.id && o.now - Date.parse(t.departed_at) < AUTO_CLOSE_MS) ?? null;
  let canReturn = false;
  if (!ask && !open) {
    const ps = await punches(db, o.person.id, o.now);
    const here = ps.filter((p) => p.location_id === o.loc.id);
    const lastOut = here.filter((p) => p.out != null && p.out <= o.now).map((p) => p.out!).sort((a, b) => b - a)[0] ?? null;
    const recent = trips.some((t) => t.direction === 'from_work' && t.location_id === o.loc.id && o.now - Date.parse(t.departed_at) < 12 * 3600_000);
    canReturn = returnAllowed({ on: true, clockedIn: ps.some((p) => p.out == null), lastOutAt: lastOut, arrivedAt: o.arrivedAt && !here.length ? Date.parse(o.arrivedAt) : null, hasReturn: recent }, o.now);
  }
  return { ask, on, trips: trips.map(workerTrip), can_return: canReturn, open_return: open ? workerTrip(open) : null };
}

/** The worker's own answer. Allowed is kept on the person (their profile's "Commute logging"); a "no" is remembered on each
 *  assignment it was given for, so that assignment does not ask again. Recorded trips stay either way. */
export async function setTracking(db: Db, person: Row, on: boolean, via: string, declinedAssignmentIds: string[] = []) {
  const now = new Date().toISOString();
  if (!!person.travel_tracking !== on) {
    must(await db.from('personnel').update({ travel_tracking: on, travel_tracking_at: now, ...(on ? { travel_consent_version: COMMUTE_CONSENT_VERSION } : {}) }).eq('id', person.id));
    const log = await db.from('audit_logs').insert({ user_email: via, action_type: on ? 'commute_logging_on' : 'commute_logging_off', resource_type: 'personnel', resource_id: person.id,
      changes_before: { commute_logging: !!person.travel_tracking }, changes_after: { commute_logging: on }, metadata: { personnel_name: [person.first_name, person.last_name].filter(Boolean).join(' ') }, success: true });
    if (log.error) console.error('[commute] audit failed', log.error.code);
  }
  if (!on && declinedAssignmentIds.length) must(await db.from('location_assignments').update({ commute_declined_at: now }).in('id', declinedAssignmentIds).is('commute_declined_at', null));
}

type Tap = { lat: number; lng: number; accuracy?: number } | null;
/** Leaving: opens the trip for that day and direction, for everyone. The point is kept only when the worker allowed commute
 *  logging. `for_review` marks the trips staff see as Travel lines (rule on and home estimate over the threshold). */
export async function openTrip(db: Db, o: { person: Row; loc: Row; assignmentId: string; workDate: string; direction: 'to_work' | 'from_work'; at: string; pos: Tap }): Promise<Row | null> {
  if (!commuteApplies(await personKind(db, o.person.id))) return null;
  const rule = await loadRule(db, o.loc);
  const estimate = homeEstimate({ lat: o.person.home_lat, lng: o.person.home_lng }, o.loc);
  const pos = commutePoint(!!o.person.travel_tracking, o.pos);
  const r = await db.from('travel_trips').upsert({ personnel_id: o.person.id, location_id: o.loc.id, project_id: o.loc.project_id ?? null, location_assignment_id: o.assignmentId, work_date: o.workDate, direction: o.direction,
    departed_at: o.at, departed_lat: pos?.lat ?? null, departed_lng: pos?.lng ?? null, departed_accuracy_m: pos?.accuracy ?? null, estimate_minutes: estimate, for_review: eligible(rule, estimate) },
    { onConflict: 'location_assignment_id,work_date,direction', ignoreDuplicates: true }).select('id');
  if (r.error) throw r.error;
  return r.data?.[0] ?? null;
}
/** Arriving (or the 4-hour automatic close): logs the minutes, works out the review flags and leaves the trip Pending for staff. */
export async function closeTrip(db: Db, trip: Row, o0: { person: Row; at: string; pos: Tap; auto?: boolean }): Promise<Row> {
  const o = { ...o0, pos: o0.auto ? null : commutePoint(!!o0.person.travel_tracking, o0.pos) };
  const dep = Date.parse(trip.departed_at), end = o.auto ? null : Date.parse(o.at);
  const flags = tripFlags({ direction: trip.direction, departedAt: dep, endedAt: end, autoClosed: !!o.auto, estimateMin: trip.estimate_minutes,
    departed: { lat: trip.departed_lat, lng: trip.departed_lng }, ended: o.pos, home: { lat: o.person.home_lat, lng: o.person.home_lng }, punches: await punches(db, trip.personnel_id, dep) });
  const u = await db.from('travel_trips').update({ ended_at: o.auto ? null : o.at, ended_lat: o.pos?.lat ?? null, ended_lng: o.pos?.lng ?? null, ended_accuracy_m: o.pos?.accuracy ?? null,
    minutes: tripMinutes(dep, end), auto_closed: !!o.auto, flags, status: 'pending', updated_at: new Date().toISOString() }).eq('id', trip.id).eq('status', 'open').select('id');
  if (u.error) throw u.error;
  return u.data?.[0] ?? trip;
}
export async function openTripFor(db: Db, assignmentId: string, direction: 'to_work' | 'from_work', workDate?: string): Promise<Row | null> {
  let q = db.from('travel_trips').select('*').eq('location_assignment_id', assignmentId).eq('direction', direction).eq('status', 'open');
  if (workDate) q = q.eq('work_date', workDate);
  else q = q.gte('departed_at', new Date(Date.now() - AUTO_CLOSE_MS).toISOString());
  const r = await q.order('departed_at', { ascending: false }).limit(1);
  if (r.error) throw r.error;
  return r.data?.[0] ?? null;
}

/** Scheduled: a trip with no end closes itself 4 hours after leaving, flagged for staff. It is never approved or paid here. */
export async function closeStaleTrips(db: Db, now: number, dry: boolean): Promise<{ closed: number }> {
  const stale = must(await db.from('travel_trips').select('*').eq('status', 'open').lt('departed_at', new Date(now - AUTO_CLOSE_MS).toISOString()).limit(200)) as Row[];
  if (dry || !stale.length) return { closed: dry ? stale.length : 0 };
  const people = must(await db.from('personnel').select('id,home_lat,home_lng,travel_tracking').in('id', [...new Set(stale.map((t) => t.personnel_id))])) as Row[];
  let closed = 0;
  for (const t of stale) {
    const person = people.find((p) => p.id === t.personnel_id);
    if (!person) continue;
    try { await closeTrip(db, t, { person, at: new Date(now).toISOString(), pos: null, auto: true }); closed++; } catch (e) { console.error('[travel] auto close failed', (e as Error).message); }
  }
  return { closed };
}

/** The person's own arrival page for an assignment (same derived personal token as /confirm). Null when that link was never sent:
 *  nothing is minted from here, so the daily confirmation list is not changed by a punch. */
export async function arrivePath(db: Db, assignmentId: string): Promise<string | null> {
  const token = await confirmToken(assignmentId);
  if (!token) return null;
  const cur = must(await db.from('assignment_confirmations').select('token_hash,expires_at,declined_at').eq('location_assignment_id', assignmentId).maybeSingle()) as Row | null;
  return cur && !cur.declined_at && cur.token_hash === await sha256Hex(token) && Date.parse(cur.expires_at) > Date.now() ? `/arrive/${token}` : null;
}
