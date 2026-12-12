// Arrival link (/arrive/:token): same personal token as /confirm. The link alone shows only the site, city and
// report time. After the code on this device: POC, "Start route" (records the time they leave and, if they allow
// it, one location point, then opens their map app with the destination inside the link; the address is never
// printed), an estimated ETA they can adjust, and "I've arrived" with one location reading and a signature.
// Nothing is tracked in between and no routing service is called. An arrival is a record only: it never clocks
// anyone in and never touches visits, hours or pay.
import { z } from 'npm:zod@3';
import { json } from '../_shared/signinJobs.ts';
import { Devices, contactsOf, deviceOk, lockedInfo } from '../_shared/linkGate.ts';
import { LOCATION_REQUIRED_VERSION, MAP_APPS, arrivalAllowed, clampEta, commuteFromTrip, currentTrip, estimateCommute, fence, isLate, locationGate, locationRequired, routeUrls } from '../_shared/arrival.ts';
import { personKind } from '../_shared/recruitingGate.ts';
import { shiftAt } from '../_shared/rosterRules.ts';
import { addDay, dayAt } from '../_shared/reconciliation.ts';
import { savedCommute } from '../_shared/arrivalTrip.ts';
import { arrivalReading, commutePoint } from '../_shared/commute.ts';
import { closeTrip, openTrip, openTripFor, setTracking, travelState } from '../_shared/travelRun.ts';

const token = z.string().min(20).max(100).regex(/^[A-Za-z0-9_-]+$/);
const gps = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).optional() };
export const arrivalActions = [
  z.object({ action: z.literal('arrival_get'), token, devices: Devices }),
  z.object({ action: z.literal('arrival_map_app'), token, devices: Devices, app: z.enum(MAP_APPS) }),
  // Subcontractor/agency workers only: the required "Allow" to the location check-in question (there is no "Don't allow").
  z.object({ action: z.literal('arrival_allow_location'), token, devices: Devices }),
  // Subcontractor/agency workers whose photo is on file without the face-photo consent: their agreement, recorded like the form's.
  z.object({ action: z.literal('arrival_face_consent'), token, devices: Devices }),
  z.object({ action: z.literal('arrival_depart'), token, devices: Devices, lat: gps.lat.optional(), lng: gps.lng.optional(), accuracy: gps.accuracy }),
  z.object({ action: z.literal('arrival_eta'), token, devices: Devices, eta_at: z.string().datetime() }),
  z.object({ action: z.literal('arrival_check'), token, devices: Devices, ...gps }),
  z.object({ action: z.literal('arrived'), token, devices: Devices, lat: gps.lat.optional(), lng: gps.lng.optional(), accuracy: gps.accuracy,
    reason: z.string().trim().max(300).optional(), signature_png_base64: z.string().min(100).max(280000) }),
  // Commute logging: the worker's answer to the one permission question, and the return trip (leaving the site, then "I'm home").
  z.object({ action: z.literal('travel_opt'), token, devices: Devices, on: z.boolean() }),
  z.object({ action: z.literal('travel_return_start'), token, devices: Devices, lat: gps.lat.optional(), lng: gps.lng.optional(), accuracy: gps.accuracy }),
  z.object({ action: z.literal('travel_home'), token, devices: Devices, lat: gps.lat.optional(), lng: gps.lng.optional(), accuracy: gps.accuracy }),
] as const;
export const isArrivalAction = (a: string) => a.startsWith('arrival_') || a.startsWith('travel_') || a === 'arrived';

// deno-lint-ignore no-explicit-any
type Db = any; type Row = Record<string, any>;
type Ctx = { c: Row; asg: Row; loc: Row; person: Row; checkin: Row | null; checkinOut: Row | null; zone: string; ended: boolean; myStart: string };

// deno-lint-ignore no-explicit-any
export async function handleArrival(db: Db, v: any, x: Ctx): Promise<Response> {
  // The link dies with the assignment: ended, unassigned from the project, or declined.
  if (x.ended || x.c.declined_at || x.asg.status === 'unassigned') return json({ error: 'expired' }, 410);
  const now = Date.now(), nowIso = new Date(now).toISOString();
  // The trip is for one shift: the first day's report time, then each day's own shift start.
  const today = dayAt(nowIso, x.zone);
  const reportAt = new Date(currentTrip(x.c.report_at ? Date.parse(x.c.report_at) : null, shiftAt(today, x.myStart, x.zone), shiftAt(addDay(today), x.myStart, x.zone), now)).toISOString();
  const workDate = dayAt(reportAt, x.zone);
  const found = await db.from('assignment_arrivals').select('*').eq('location_assignment_id', x.c.location_assignment_id).eq('work_date', workDate).maybeSingle();
  if (found.error) throw found.error;
  let row: Row | null = found.data;
  const base = { ok: true, location: { name: x.loc.name, city: [x.loc.city, x.loc.state].filter(Boolean).join(', ') }, report_at: reportAt, zone: x.zone };
  const contacts = contactsOf(x.person.phone, x.person.email);
  if (!(await deviceOk(db, contacts, v.devices))) {
    if (v.action !== 'arrival_get') return json({ error: 'verification_required' }, 401);
    return json({ ...base, ...lockedInfo(contacts) }); // job facts only: no route, no POC, no name
  }
  const site = { lat: x.loc.lat, lng: x.loc.lng, geofence_radius_m: x.loc.geofence_radius_m };
  const state = (r: Row | null) => ({ can_arrive: arrivalAllowed(reportAt, x.zone, now), arrived_at: r?.arrived_at ?? null, in_geofence: r?.in_geofence ?? null, needs_review: !!r?.needs_review,
    departed_at: r?.departed_at ?? null, eta_at: r?.eta_at ?? null, eta_confirmed: !!r?.eta_confirmed_at, late: isLate(r?.eta_at, reportAt), has_fence: site.lat != null && site.lng != null });
  const ensure = async () => {
    if (row) return row;
    const ins = await db.from('assignment_arrivals').upsert({ location_assignment_id: x.c.location_assignment_id, location_id: x.loc.id, personnel_id: x.person.id, report_at: reportAt, work_date: workDate }, { onConflict: 'location_assignment_id,work_date' }).select('*').single();
    if (ins.error) throw ins.error;
    row = ins.data; return row!;
  };
  const patch = async (p: Row) => { const u = await db.from('assignment_arrivals').update({ ...p, updated_at: nowIso }).eq('id', (await ensure()).id).select('*').single(); if (u.error) throw u.error; row = u.data; };

  const who = [x.person.first_name, x.person.last_name].filter(Boolean).join(' ');
  const test = String(x.loc.name).startsWith('ZZ TEST');
  // Running late (ETA after the report time): one notice in the staff bell. Staff are never texted.
  const lateNotice = async () => {
    if (!row || row.late_notified_at || !isLate(row.eta_at, reportAt)) return;
    await patch({ late_notified_at: nowIso });
    if (test) return;
    const clock = new Intl.DateTimeFormat('en-US', { timeZone: x.zone, hour: 'numeric', minute: '2-digit' }).format(new Date(row!.eta_at));
    const staff = await db.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
    const rows = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({ user_id, title: `Running late: ${who}`,
      message: `${who} left for ${x.loc.name} and expects to arrive about ${clock}, after the report time.`, notification_type: 'arrival_late', is_read: false, priority: 'normal',
      link_url: `/projects/${x.loc.project_id}/locations/${x.loc.id}?tab=crew`, related_id: row!.id, group_key: `arrival_late_${row!.id}` }));
    if (rows.length) { const n = await db.from('admin_notifications').insert(rows); if (n.error) console.error('[arrival] late notice failed', n.error.code); }
  };

  // Location check-in is required for subcontractor/agency workers, optional for our own direct hires.
  const mustLocate = locationRequired(await personKind(db, x.person.id));
  const locationState = () => ({ required: mustLocate, allowed: !!x.person.travel_tracking });
  const travel = (arrivedAt = row?.arrived_at ?? null) => travelState(db, { person: x.person, loc: x.loc, assignmentId: x.c.location_assignment_id, declinedAt: x.asg.commute_declined_at ?? null, arrivedAt, now });
  const faceNeeded = async () => { const r = await db.rpc('_needs_face_consent', { p_personnel: x.person.id }); return !r.error && r.data === true; };
  if (v.action === 'arrival_face_consent') {
    if (!(await faceNeeded())) return json({ ok: true, face_consent_needed: false });
    const s = await db.rpc('save_profile_update', { p_type: 'personnel', p_id: x.person.id, p_patch: { biometric_consent: true } });
    if (s.error) throw s.error;
    const log = await db.from('audit_logs').insert({ user_email: 'worker link', action_type: 'face_photo_consent', resource_type: 'personnel', resource_id: x.person.id,
      changes_before: { face_photo_consent: false }, changes_after: { face_photo_consent: true }, metadata: { personnel_name: who, source: 'arrival link' }, success: true });
    if (log.error) console.error('[arrival] audit failed', log.error.code);
    return json({ ok: true, face_consent_needed: await faceNeeded() });
  }
  if (v.action === 'arrival_get') {
    // "Clock in now?" after arriving: the person's own existing punch link, when they have one. Nothing is minted here.
    const punch = await db.from('site_checkin_tokens').select('id').eq('personnel_id', x.person.id).eq('location_id', x.loc.id).gt('expires_at', nowIso).order('created_at', { ascending: false }).limit(1);
    const address = [x.loc.address, [x.loc.city, [x.loc.state, x.loc.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ');
    return json({ ...base, first_name: x.person.first_name, role: x.asg.role_label,
      poc: x.loc.poc_name || x.loc.poc_phone ? { name: x.loc.poc_name ?? null, phone: x.loc.poc_phone ?? null } : null,
      route: routeUrls({ ...site, address }), map_app: (MAP_APPS as readonly string[]).includes(x.person.map_app) ? x.person.map_app : null, arrival: state(row),
      checkin: x.checkinOut, travel: await travel(), location_checkin: locationState(), face_consent_needed: await faceNeeded(), punch_path: punch.data?.[0]?.id ? `/punch/${punch.data[0].id}` : null });
  }

  if (v.action === 'arrival_map_app') {
    const u = await db.from('personnel').update({ map_app: v.app }).eq('id', x.person.id);
    if (u.error) throw u.error;
    return json({ ok: true, map_app: v.app });
  }

  if (v.action === 'arrival_allow_location') {
    if (!mustLocate) return json({ error: 'not_available' }, 409);
    if (!x.person.travel_tracking) {
      const u = await db.from('personnel').update({ travel_tracking: true, travel_tracking_at: nowIso, travel_consent_version: LOCATION_REQUIRED_VERSION }).eq('id', x.person.id);
      if (u.error) throw u.error;
      // Keeps the agency form's own record in step when the worker already has one.
      const o = await db.from('agency_worker_onboarding').update({ location_consent: true, location_consent_at: nowIso, location_consent_version: LOCATION_REQUIRED_VERSION, updated_at: nowIso }).eq('personnel_id', x.person.id);
      if (o.error) console.error('[arrival] agency form location update failed', o.error.code);
      const log = await db.from('audit_logs').insert({ user_email: 'worker link', action_type: 'location_checkin_on', resource_type: 'personnel', resource_id: x.person.id,
        changes_before: { location_checkin: false }, changes_after: { location_checkin: true }, metadata: { personnel_name: who, version: LOCATION_REQUIRED_VERSION }, success: true });
      if (log.error) console.error('[arrival] audit failed', log.error.code);
      x.person.travel_tracking = true;
    }
    return json({ ok: true, location_checkin: locationState() });
  }

  const pos = typeof v.lat === 'number' && typeof v.lng === 'number' ? { lat: v.lat, lng: v.lng } : null;
  const tap = pos ? { ...pos, accuracy: v.accuracy as number | undefined } : null;

  if (v.action === 'travel_opt') {
    // Everyone is asked, whatever the distance. "Don't allow" is remembered on this assignment so it does not ask again.
    if (!(await travel())) return json({ error: 'not_available' }, 409);
    await setTracking(db, x.person, v.on, 'worker link', v.on ? [] : [x.c.location_assignment_id]);
    x.person.travel_tracking = v.on;
    if (!v.on) x.asg.commute_declined_at = x.asg.commute_declined_at ?? nowIso;
    return json({ ok: true, travel: await travel() });
  }
  if (v.action === 'travel_return_start') {
    const cur = await travel();
    if (!cur) return json({ error: 'not_available' }, 409);
    if (cur.open_return) return json({ ok: true, travel: cur });
    if (!cur.can_return) return json({ error: 'not_available' }, 409);
    await openTrip(db, { person: x.person, loc: x.loc, assignmentId: x.c.location_assignment_id, workDate: today, direction: 'from_work', at: nowIso, pos: tap });
    return json({ ok: true, travel: await travel() });
  }
  if (v.action === 'travel_home') {
    const open = await openTripFor(db, x.c.location_assignment_id, 'from_work');
    if (!open) return json({ error: 'not_available' }, 409);
    await closeTrip(db, open, { person: x.person, at: nowIso, pos: tap });
    return json({ ok: true, travel: await travel() });
  }
  const f = fence(site, pos);

  if (v.action === 'arrival_check') return json({ ok: true, in_geofence: f.inside, has_fence: f.has });

  if (v.action === 'arrival_depart') {
    // "Start route" = leaving now: the time, and one location point when they allowed it. Recorded once per shift.
    if (row?.arrived_at || row?.departed_at) return json({ ok: true, arrival: state(row) });
    const allowed = arrivalAllowed(reportAt, x.zone, now);
    if (allowed !== 'ok') return json({ error: allowed }, 409);
    const gate = locationGate(mustLocate, !!x.person.travel_tracking, !!pos);
    if (gate) return json({ error: gate }, 409);
    const est = estimateCommute({ saved: await savedCommute(db, x.person.id, x.loc.id), from: commutePoint(!!x.person.travel_tracking, pos), home: { lat: x.person.home_lat, lng: x.person.home_lng }, site });
    // Not allowed (or not answered yet): the time only, no point.
    const from = commutePoint(!!x.person.travel_tracking, pos);
    await patch({ departed_at: nowIso, departed_lat: from?.lat ?? null, departed_lng: from?.lng ?? null, departed_accuracy_m: from ? v.accuracy ?? null : null,
      eta_at: est ? new Date(now + est.minutes * 60_000).toISOString() : null, eta_source: est?.source ?? null, eta_confirmed_at: null });
    // Only the latest trip keeps its departure: earlier days keep their arrival record and nothing else.
    const old = await db.from('assignment_arrivals').update({ departed_at: null, departed_lat: null, departed_lng: null, departed_accuracy_m: null, eta_at: null, eta_source: null, eta_confirmed_at: null, leave_by_at: null, updated_at: nowIso })
      .eq('location_assignment_id', x.c.location_assignment_id).lt('work_date', workDate).not('departed_at', 'is', null);
    if (old.error) console.error('[arrival] old trip cleanup failed', old.error.code);
    // The same tap opens the commute record to work (its own record; silent, no extra screen).
    try { await openTrip(db, { person: x.person, loc: x.loc, assignmentId: x.c.location_assignment_id, workDate, direction: 'to_work', at: nowIso, pos: tap }); } catch (e) { console.error('[arrival] travel trip open failed', (e as Error).message); }
    await lateNotice();
    return json({ ok: true, arrival: state(row) });
  }

  if (v.action === 'arrival_eta') {
    if (!row?.departed_at || row.arrived_at) return json({ error: 'not_available', arrival: state(row) }, 409);
    const eta = new Date(clampEta(Date.parse(v.eta_at), Date.parse(row.departed_at))).toISOString();
    await patch({ eta_at: eta, eta_confirmed_at: nowIso, ...(row.eta_at && Math.abs(Date.parse(row.eta_at) - Date.parse(eta)) < 60_000 ? {} : { eta_source: 'typed' }) });
    await lateNotice();
    return json({ ok: true, arrival: state(row) });
  }

  // arrived
  if (row?.arrived_at) return json({ ok: true, arrival: state(row) });
  const allowed = arrivalAllowed(reportAt, x.zone, now);
  if (allowed !== 'ok') return json({ error: allowed }, 409);
  // No "no location" path for subcontractor/agency workers: staff use Mark on site on the roster instead.
  const gate = locationGate(mustLocate, !!x.person.travel_tracking, !!pos);
  if (gate) return json({ error: gate }, 409);
  const reason = (v.reason ?? '').trim();
  // Off site, or no GPS reading at all: a reason is required and staff review it, as with an off-site punch.
  const offSite = f.inside === false || !pos;
  if (offSite && reason.length < 3) return json({ error: 'reason_required', in_geofence: f.inside, has_gps: !!pos }, 409);
  const b64 = String(v.signature_png_base64).replace(/^data:image\/png;base64,/, '');
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); } catch { return json({ error: 'bad_signature' }, 400); }
  if (bytes.length < 100 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return json({ error: 'bad_signature' }, 400);
  const path = `arrival-signatures/${x.person.id}/${x.c.location_assignment_id}-${workDate}.png`;
  const up = await db.storage.from('project-documents').upload(path, bytes, { contentType: 'image/png', upsert: false });
  if (up.error) { const ex = await db.storage.from('project-documents').download(path); if (!ex.data) return json({ error: 'unavailable' }, 500); }
  await patch({ arrived_at: nowIso, ...arrivalReading(!!x.person.travel_tracking, pos, v.accuracy, f),
    off_site_reason: offSite ? reason : null, needs_review: offSite, signature_path: path });
  // Commute = arrival - departure, the latest value only, kept on the person's place on this site's roster.
  const commute = offSite ? null : commuteFromTrip(row!.departed_at, now);
  if (commute != null) {
    const cu = await db.from('location_assignments').update({ commute_minutes: commute, commute_updated_at: nowIso }).eq('id', x.c.location_assignment_id);
    if (cu.error) console.error('[arrival] commute save failed', cu.error.code);
  }
  try { const trip = await openTripFor(db, x.c.location_assignment_id, 'to_work', workDate); if (trip) await closeTrip(db, trip, { person: x.person, at: nowIso, pos: tap }); } catch (e) { console.error('[arrival] travel trip close failed', (e as Error).message); }
  // Counts as the first-day check-in, so the no-show steps stop. Nothing is written to visits, punches or time entries.
  if (x.checkin?.status === 'booked') {
    const u = await db.from('assignment_checkins').update({ status: 'checked_in', checked_in_at: nowIso, checked_in_via: 'link', updated_at: nowIso }).eq('id', x.checkin.id).eq('status', 'booked');
    if (u.error) console.error('[arrival] check-in update failed', u.error.code);
  }
  const log = await db.from('audit_logs').insert({ user_email: 'worker link', action_type: 'arrival_confirmed', resource_type: 'personnel', resource_id: x.person.id, changes_before: {},
    changes_after: { arrived_at: nowIso, in_geofence: f.inside, needs_review: offSite }, metadata: { personnel_name: who, location_id: x.loc.id, location_name: x.loc.name, location_assignment_id: x.c.location_assignment_id, clock_in: false }, success: true });
  if (log.error) console.error('[arrival] audit failed', log.error.code);
  if (offSite && !test) {
    const staff = await db.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
    const rows = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({ user_id, title: `Arrival off site: ${who}`,
      message: `${who} confirmed arrival for ${x.loc.name} ${pos ? 'from outside the site area' : 'without a location reading'}. Reason: ${reason}`, notification_type: 'arrival_review', is_read: false, priority: 'high',
      link_url: `/projects/${x.loc.project_id}/locations/${x.loc.id}?tab=crew`, related_id: row!.id, group_key: `arrival_review_${row!.id}` }));
    if (rows.length) { const n = await db.from('admin_notifications').insert(rows); if (n.error) console.error('[arrival] staff alert failed', n.error.code); }
  }
  return json({ ok: true, arrival: state(row), travel: await travel(nowIso) });
}
