// Day-one arrival link (/arrive/:token): same personal token as /confirm. The link alone shows only the site,
// city and report time. After the code on this device: POC, a route link (the address is inside the link, never
// printed), the existing check-in buttons (shared with /confirm) and "I've arrived" with one GPS reading and a
// signature. No tracking and no routing. An arrival is a record only: it never clocks anyone in or touches hours or pay.
import { z } from 'npm:zod@3';
import { json } from '../_shared/signinJobs.ts';
import { Devices, contactsOf, deviceOk, lockedInfo } from '../_shared/linkGate.ts';
import { arrivalAllowed, fence, onMyWayAllowed, routeUrls } from '../_shared/arrival.ts';

const token = z.string().min(20).max(100).regex(/^[A-Za-z0-9_-]+$/);
const gps = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).optional() };
export const arrivalActions = [
  z.object({ action: z.literal('arrival_get'), token, devices: Devices }),
  z.object({ action: z.literal('arrival_check'), token, devices: Devices, ...gps }),
  z.object({ action: z.literal('arrived'), token, devices: Devices, lat: gps.lat.optional(), lng: gps.lng.optional(), accuracy: gps.accuracy,
    reason: z.string().trim().max(300).optional(), signature_png_base64: z.string().min(100).max(280000) }),
] as const;
export const isArrivalAction = (a: string) => a.startsWith('arrival_') || a === 'arrived';

// deno-lint-ignore no-explicit-any
type Db = any; type Row = Record<string, any>;
type Ctx = { c: Row; asg: Row; loc: Row; person: Row; checkin: Row | null; checkinOut: Row | null; zone: string; ended: boolean };

// deno-lint-ignore no-explicit-any
export async function handleArrival(db: Db, v: any, x: Ctx): Promise<Response> {
  // The link dies with the assignment: ended, unassigned from the project, or declined.
  if (x.ended || x.c.declined_at || x.asg.status === 'unassigned') return json({ error: 'expired' }, 410);
  const now = Date.now(), nowIso = new Date(now).toISOString();
  const found = await db.from('assignment_arrivals').select('*').eq('location_assignment_id', x.c.location_assignment_id).maybeSingle();
  if (found.error) throw found.error;
  let row: Row | null = found.data;
  const reportAt: string | null = row?.report_at ?? x.c.report_at ?? null;
  const base = { ok: true, location: { name: x.loc.name, city: [x.loc.city, x.loc.state].filter(Boolean).join(', ') }, report_at: reportAt, zone: x.zone };
  const contacts = contactsOf(x.person.phone, x.person.email);
  if (!(await deviceOk(db, contacts, v.devices))) {
    if (v.action !== 'arrival_get') return json({ error: 'verification_required' }, 401);
    return json({ ...base, ...lockedInfo(contacts) }); // job facts only: no route, no POC, no name
  }
  const site = { lat: x.loc.lat, lng: x.loc.lng, geofence_radius_m: x.loc.geofence_radius_m };
  const state = (r: Row | null) => ({ can_arrive: arrivalAllowed(reportAt, x.zone, now), arrived_at: r?.arrived_at ?? null, in_geofence: r?.in_geofence ?? null, needs_review: !!r?.needs_review,
    eta_at: r?.eta_at ?? null, has_fence: site.lat != null && site.lng != null,
    can_on_my_way: onMyWayAllowed({ checkinStatus: x.checkin?.status ?? null, startAt: x.checkin?.start_at ?? null, reportAt, hasArrival: !!r, arrived: !!r?.arrived_at }, now) === 'ok' });
  const ensure = async () => {
    if (row) return row;
    const ins = await db.from('assignment_arrivals').upsert({ location_assignment_id: x.c.location_assignment_id, location_id: x.loc.id, personnel_id: x.person.id, report_at: reportAt }, { onConflict: 'location_assignment_id' }).select('*').single();
    if (ins.error) throw ins.error;
    row = ins.data; return row!;
  };
  const patch = async (p: Row) => { const u = await db.from('assignment_arrivals').update({ ...p, updated_at: nowIso }).eq('id', (await ensure()).id).select('*').single(); if (u.error) throw u.error; row = u.data; };

  if (v.action === 'arrival_get') {
    const address = [x.loc.address, [x.loc.city, [x.loc.state, x.loc.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ');
    return json({ ...base, first_name: x.person.first_name, role: x.asg.role_label,
      poc: x.loc.poc_name || x.loc.poc_phone ? { name: x.loc.poc_name ?? null, phone: x.loc.poc_phone ?? null } : null,
      route: routeUrls({ ...site, address }), arrival: state(row),
      checkin: x.checkinOut });
  }

  const pos = typeof v.lat === 'number' && typeof v.lng === 'number' ? { lat: v.lat, lng: v.lng } : null;
  const f = fence(site, pos);

  if (v.action === 'arrival_check') return json({ ok: true, in_geofence: f.inside, has_fence: f.has });

  // arrived
  if (row?.arrived_at) return json({ ok: true, arrival: state(row) });
  const allowed = arrivalAllowed(reportAt, x.zone, now);
  if (allowed !== 'ok') return json({ error: allowed }, 409);
  const reason = (v.reason ?? '').trim();
  // Off site, or no GPS reading at all: a reason is required and staff review it, as with an off-site punch.
  const offSite = f.inside === false || !pos;
  if (offSite && reason.length < 3) return json({ error: 'reason_required', in_geofence: f.inside, has_gps: !!pos }, 409);
  const b64 = String(v.signature_png_base64).replace(/^data:image\/png;base64,/, '');
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); } catch { return json({ error: 'bad_signature' }, 400); }
  if (bytes.length < 100 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return json({ error: 'bad_signature' }, 400);
  const path = `arrival-signatures/${x.person.id}/${x.c.location_assignment_id}.png`;
  const up = await db.storage.from('project-documents').upload(path, bytes, { contentType: 'image/png', upsert: false });
  if (up.error) { const ex = await db.storage.from('project-documents').download(path); if (!ex.data) return json({ error: 'unavailable' }, 500); }
  await patch({ arrived_at: nowIso, arrived_lat: pos?.lat ?? null, arrived_lng: pos?.lng ?? null, arrived_accuracy_m: v.accuracy ?? null, in_geofence: f.inside, distance_m: f.distance,
    off_site_reason: offSite ? reason : null, needs_review: offSite, signature_path: path });
  const who = [x.person.first_name, x.person.last_name].filter(Boolean).join(' ');
  // Counts as the first-day check-in, so the no-show steps stop. Nothing is written to visits, punches or time entries.
  if (x.checkin?.status === 'booked') {
    const u = await db.from('assignment_checkins').update({ status: 'checked_in', checked_in_at: nowIso, checked_in_via: 'link', updated_at: nowIso }).eq('id', x.checkin.id).eq('status', 'booked');
    if (u.error) console.error('[arrival] check-in update failed', u.error.code);
  }
  const log = await db.from('audit_logs').insert({ user_email: 'worker link', action_type: 'arrival_confirmed', resource_type: 'personnel', resource_id: x.person.id, changes_before: {},
    changes_after: { arrived_at: nowIso, in_geofence: f.inside, needs_review: offSite }, metadata: { personnel_name: who, location_id: x.loc.id, location_name: x.loc.name, location_assignment_id: x.c.location_assignment_id, clock_in: false }, success: true });
  if (log.error) console.error('[arrival] audit failed', log.error.code);
  if (offSite && !String(x.loc.name).startsWith('ZZ TEST')) {
    const staff = await db.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
    const rows = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({ user_id, title: `Arrival off site: ${who}`,
      message: `${who} confirmed arrival for ${x.loc.name} ${pos ? 'from outside the site area' : 'without a location reading'}. Reason: ${reason}`, notification_type: 'arrival_review', is_read: false, priority: 'high',
      link_url: `/projects/${x.loc.project_id}/locations/${x.loc.id}?tab=crew`, related_id: row!.id, group_key: `arrival_review_${row!.id}` }));
    if (rows.length) { const n = await db.from('admin_notifications').insert(rows); if (n.error) console.error('[arrival] staff alert failed', n.error.code); }
  }
  return json({ ok: true, arrival: state(row) });
}
