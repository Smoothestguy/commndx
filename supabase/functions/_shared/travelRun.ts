// Travel pay I/O shared by the arrival link, the punch page hint, the staff action and the scheduled run.
// Rules are in travelPay.ts. A trip is two taps: leaving and arriving (one point each, nothing in between).
// Trips are kept apart from visits, punches and time entries; nothing here pays anyone automatically.
import { sha256Hex } from './applyShortcuts.ts';
import { confirmToken } from './checkinRun.ts';
import { AUTO_CLOSE_MS, TRAVEL_CONSENT_VERSION, eligible, homeEstimate, resolveRule, returnAllowed, tripFlags, tripMinutes, type Rule } from './travelPay.ts';

// deno-lint-ignore no-explicit-any
type Db = any; type Row = Record<string, any>;
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
export const TRIP_PUBLIC = 'id,work_date,direction,departed_at,ended_at,minutes,status,approved_minutes,payable_minutes,auto_closed,location_id';

/** The travel pay rule in force at a site (site override, project override, company), or null when it is off there. */
export async function loadRule(db: Db, loc: Row): Promise<Rule | null> {
  const rows = must(await db.from('travel_pay_rules').select('scope,project_id,location_id,enabled,threshold_minutes,pay_basis,rate_source,travel_rate,daily_cap_hours')) as Rule[];
  return resolveRule(rows, { locationId: loc.id, projectId: loc.project_id });
}
/** Clock periods of this person around a trip, at any site (for the overlap flag and the "clocked in now" test). */
async function punches(db: Db, personnelId: string, from: number): Promise<{ in: number; out: number | null; location_id: string }[]> {
  const rows = must(await db.from('personnel_location_trail').select('in_at,out_at,location_id').eq('personnel_id', personnelId).gte('in_at', new Date(from - 36 * 3600_000).toISOString())) as Row[];
  return rows.filter((r) => r.in_at).map((r) => ({ in: Date.parse(r.in_at), out: r.out_at ? Date.parse(r.out_at) : null, location_id: r.location_id }));
}

/** What the worker's page needs: whether the toggle is offered, its state, the return-trip state and their own recent trips. */
export async function travelState(db: Db, o: { person: Row; loc: Row; assignmentId: string; arrivedAt: string | null; now: number }) {
  const rule = await loadRule(db, o.loc);
  const estimate = homeEstimate({ lat: o.person.home_lat, lng: o.person.home_lng }, o.loc);
  const offered = eligible(rule, estimate);
  const on = !!o.person.travel_tracking;
  if (!offered && !on) return { offered: false, on: false, trips: [] as Row[], can_return: false, open_return: null as Row | null };
  const trips = must(await db.from('travel_trips').select(TRIP_PUBLIC).eq('personnel_id', o.person.id).order('departed_at', { ascending: false }).limit(10)) as Row[];
  // A trip left open for more than 4 hours is no longer finishable by the worker: the scheduled run closes and flags it.
  const open = trips.find((t) => t.direction === 'from_work' && t.status === 'open' && t.location_id === o.loc.id && o.now - Date.parse(t.departed_at) < AUTO_CLOSE_MS) ?? null;
  let canReturn = false;
  if (on && offered && !open) {
    const ps = await punches(db, o.person.id, o.now);
    const here = ps.filter((p) => p.location_id === o.loc.id);
    const lastOut = here.filter((p) => p.out != null && p.out <= o.now).map((p) => p.out!).sort((a, b) => b - a)[0] ?? null;
    const recent = trips.some((t) => t.direction === 'from_work' && t.location_id === o.loc.id && o.now - Date.parse(t.departed_at) < 12 * 3600_000);
    canReturn = returnAllowed({ on, clockedIn: ps.some((p) => p.out == null), lastOutAt: lastOut, arrivedAt: o.arrivedAt && !here.length ? Date.parse(o.arrivedAt) : null, hasReturn: recent }, o.now);
  }
  return { offered, on, threshold_minutes: rule?.threshold_minutes ?? null, estimate_minutes: estimate, trips, can_return: canReturn, open_return: open };
}

/** Turn the worker's own switch on or off. Off stops new trips; recorded trips stay. */
export async function setTracking(db: Db, person: Row, on: boolean, via: string) {
  const now = new Date().toISOString();
  must(await db.from('personnel').update({ travel_tracking: on, travel_tracking_at: now, ...(on ? { travel_consent_version: TRAVEL_CONSENT_VERSION } : {}) }).eq('id', person.id));
  const log = await db.from('audit_logs').insert({ user_email: via, action_type: on ? 'travel_tracking_on' : 'travel_tracking_off', resource_type: 'personnel', resource_id: person.id,
    changes_before: { travel_tracking: !!person.travel_tracking }, changes_after: { travel_tracking: on }, metadata: { personnel_name: [person.first_name, person.last_name].filter(Boolean).join(' ') }, success: true });
  if (log.error) console.error('[travel] audit failed', log.error.code);
}

type Tap = { lat: number; lng: number; accuracy?: number } | null;
/** Leaving: opens the trip for that day and direction. Only for opted-in people at a site where they are eligible. */
export async function openTrip(db: Db, o: { person: Row; loc: Row; assignmentId: string; workDate: string; direction: 'to_work' | 'from_work'; at: string; pos: Tap }): Promise<Row | null> {
  if (!o.person.travel_tracking) return null;
  const rule = await loadRule(db, o.loc);
  const estimate = homeEstimate({ lat: o.person.home_lat, lng: o.person.home_lng }, o.loc);
  if (!eligible(rule, estimate)) return null;
  const r = await db.from('travel_trips').upsert({ personnel_id: o.person.id, location_id: o.loc.id, project_id: o.loc.project_id ?? null, location_assignment_id: o.assignmentId, work_date: o.workDate, direction: o.direction,
    departed_at: o.at, departed_lat: o.pos?.lat ?? null, departed_lng: o.pos?.lng ?? null, departed_accuracy_m: o.pos?.accuracy ?? null, estimate_minutes: estimate },
    { onConflict: 'location_assignment_id,work_date,direction', ignoreDuplicates: true }).select(TRIP_PUBLIC);
  if (r.error) throw r.error;
  return r.data?.[0] ?? null;
}
/** Arriving (or the 4-hour automatic close): logs the minutes, works out the review flags and leaves the trip Pending for staff. */
export async function closeTrip(db: Db, trip: Row, o: { person: Row; at: string; pos: Tap; auto?: boolean }): Promise<Row> {
  const dep = Date.parse(trip.departed_at), end = o.auto ? null : Date.parse(o.at);
  const flags = tripFlags({ direction: trip.direction, departedAt: dep, endedAt: end, autoClosed: !!o.auto, estimateMin: trip.estimate_minutes,
    departed: { lat: trip.departed_lat, lng: trip.departed_lng }, ended: o.pos, home: { lat: o.person.home_lat, lng: o.person.home_lng }, punches: await punches(db, trip.personnel_id, dep) });
  const u = await db.from('travel_trips').update({ ended_at: o.auto ? null : o.at, ended_lat: o.pos?.lat ?? null, ended_lng: o.pos?.lng ?? null, ended_accuracy_m: o.pos?.accuracy ?? null,
    minutes: tripMinutes(dep, end), auto_closed: !!o.auto, flags, status: 'pending', updated_at: new Date().toISOString() }).eq('id', trip.id).eq('status', 'open').select(TRIP_PUBLIC);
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
  const people = must(await db.from('personnel').select('id,home_lat,home_lng').in('id', [...new Set(stale.map((t) => t.personnel_id))])) as Row[];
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
