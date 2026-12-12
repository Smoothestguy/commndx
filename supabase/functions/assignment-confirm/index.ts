// Public page behind a personal link in the assignment text (/confirm/:token). The token (stored hashed)
// finds the assignment, but a link can be forwarded: until this device entered the code sent to the worker's
// phone, only the site, role and report time come back and nothing can be confirmed, saved or declined.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { sha256Hex } from '../_shared/applyShortcuts.ts';
import { locationZone, localStamp } from '../_shared/locationTime.ts';
import { gearPatch, confirmStatus, shiftOptions } from '../_shared/assignmentConfirm.ts';
import { Devices, contactsOf, deviceOk, lockedInfo } from '../_shared/linkGate.ts';
import { arrivalActions, handleArrival, isArrivalAction } from './arrival.ts';
import { onMyWayAllowed } from '../_shared/arrival.ts';
import { workerShift } from '../_shared/rosterRules.ts';
import { clientIp, linkSubject, openWait, staffExempt, waitMinutes } from '../_shared/attemptLimits.ts';

const token = z.string().min(20).max(100).regex(/^[A-Za-z0-9_-]+$/);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get'), token, devices: Devices }),
  z.object({ action: z.literal('receive'), token, devices: Devices, shift: z.enum(['day', 'night']).optional(), needs_ride: z.boolean().optional() }),
  z.object({
    action: z.literal('save'), token, devices: Devices,
    shirt_size: z.string().max(5).optional(), pants_waist: z.union([z.string().max(6), z.number()]).optional(),
    pants_length: z.union([z.string().max(6), z.number()]).optional(), boot_size: z.union([z.string().max(6), z.number()]).optional(),
    own_ppe: z.array(z.string().max(30)).max(10).optional(), needs_ride: z.boolean().nullable().optional(),
    emergency_name: z.string().trim().max(120).optional(), emergency_phone: z.string().trim().max(40).optional(),
  }),
  z.object({ action: z.literal('decline'), token, devices: Devices, reason: z.string().trim().max(300).optional() }),
  // First-day check-in: "I'm coming", "On my way" on the morning of, and "Request to be put back" after a missed deadline.
  z.object({ action: z.literal('checkin'), token, devices: Devices, needs_ride: z.boolean().nullable().optional(), needs_lodging: z.boolean().nullable().optional() }),
  z.object({ action: z.literal('on_my_way'), token, devices: Devices, eta_minutes: z.number().int().min(0).max(600) }),
  z.object({ action: z.literal('request_back'), token, devices: Devices }),
  ...arrivalActions,
]);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
    const v = parsed.data, db = service();

    const found = await db.from('assignment_confirmations').select('*').eq('token_hash', await sha256Hex(v.token)).maybeSingle();
    if (found.error) throw found.error;
    const c = found.data;
    if (!c) return json({ error: 'not_found' }, 404);
    if (new Date(c.expires_at).getTime() < Date.now()) return json({ error: 'expired' }, 410);
    // Page opens of /confirm and /arrive are limited per link per hour; over that the page says "Please wait".
    // Only the opening read is counted, never a button, and never for signed-in office staff.
    if ((v.action === 'get' || v.action === 'arrival_get') && !(await staffExempt(req))) {
      const wait = await openWait(db, linkSubject(await sha256Hex(`confirm:${v.token}`)), clientIp(req), { kind: 'confirm', personType: 'personnel', personId: c.personnel_id });
      if (wait > 0) return json({ ok: true, wait: true, minutes: waitMinutes(wait) });
    }

    const [asg, loc, person] = await Promise.all([
      db.from('location_assignments').select('id,status,unassigned_at,role_label,shift_choice,commute_declined_at').eq('id', c.location_assignment_id).maybeSingle(),
      db.from('project_locations').select('id,name,address,city,state,zip,timezone,status,project_id,day_shift_start,night_shift_start,day_shift_end,night_shift_end,lat,lng,geofence_radius_m,poc_name,poc_phone').eq('id', c.location_id).maybeSingle(),
      db.from('personnel').select('id,first_name,last_name,phone,email,shirt_size,pants_waist,pants_length,boot_size,own_ppe,map_app,home_lat,home_lng,travel_tracking').eq('id', c.personnel_id).maybeSingle(),
    ]);
    if (asg.error) throw asg.error; if (loc.error) throw loc.error; if (person.error) throw person.error;
    if (!asg.data || !loc.data || !person.data) return json({ error: 'not_found' }, 404);
    if (loc.data.status === 'closed') return json({ error: 'expired' }, 410);
    const project = await db.from('projects').select('*').eq('id', loc.data.project_id).maybeSingle();
    if (project.error) throw project.error;
    const shifts = shiftOptions(loc.data, project.data ?? {});
    const ck = await db.from('assignment_checkins').select('id,status,start_at,deadline_at,needs_ride,needs_lodging,on_my_way_at,eta_minutes,reinstate_requested_at,unassigned_at').eq('location_assignment_id', c.location_assignment_id).neq('status', 'cancelled').order('start_date', { ascending: false }).limit(1).maybeSingle();
    if (ck.error) throw ck.error;
    const checkin = ck.data;
    const missed = checkin?.status === 'unassigned_no_checkin';
    const ended = asg.data.status === 'unassigned' || (!!asg.data.unassigned_at && new Date(asg.data.unassigned_at).getTime() <= Date.now());
    // An ended assignment only stays readable for the person who said they can't make it.
    // ...and for someone unassigned for not checking in, who can ask to be put back.
    if (ended && !c.declined_at && !missed) return json({ error: 'expired' }, 410);
    const zone = locationZone(loc.data, project.data ?? {});
    // Day-one arrival link: same token, its own page and record (never a clock-in).
    // What the worker's check-in buttons need; the same shape on /confirm and /arrive.
    const checkinOut = checkin ? {
      status: checkin.status, deadline: localStamp(checkin.deadline_at, zone), deadline_at: checkin.deadline_at, start_at: checkin.start_at,
      needs_ride: checkin.needs_ride, needs_lodging: checkin.needs_lodging, on_my_way_at: checkin.on_my_way_at, eta_minutes: checkin.eta_minutes,
      eta_at: checkin.on_my_way_at && checkin.eta_minutes != null ? new Date(Date.parse(checkin.on_my_way_at) + checkin.eta_minutes * 60_000).toISOString() : null,
      back_requested: !!checkin.reinstate_requested_at, needs_onboarding: asg.data.status === 'pending',
    } : null;
    if (isArrivalAction(v.action)) return await handleArrival(db, v, { c, asg: asg.data, loc: loc.data, person: person.data, checkin, checkinOut, zone, ended,
      myStart: String((workerShift(asg.data.shift_choice) === 'night' ? loc.data.night_shift_start || project.data?.night_shift_start || '18:00' : loc.data.day_shift_start || project.data?.day_shift_start || '06:00')).slice(0, 5) });

    const report = c.report_at ? localStamp(c.report_at, zone) : null;
    const contacts = contactsOf(person.data.phone, person.data.email);
    if (!(await deviceOk(db, contacts, v.devices))) {
      if (v.action !== 'get') return json({ error: 'verification_required' }, 401);
      // Job facts only: the site by name and city, the role and when to report. No street address, no name.
      return json({ ok: true, ...lockedInfo(contacts), location: { name: loc.data.name, city: [loc.data.city, loc.data.state].filter(Boolean).join(', ') }, role: asg.data.role_label, report, zone });
    }

    if (v.action === 'get') {
      if (!c.opened_at) { const u = await db.from('assignment_confirmations').update({ opened_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', c.id).is('opened_at', null); if (u.error) throw u.error; }
      const contact = await db.from('emergency_contacts').select('contact_name,phone').eq('personnel_id', c.personnel_id).order('is_primary', { ascending: false }).order('created_at').limit(1);
      if (contact.error) throw contact.error;
      return json({
        ok: true,
        first_name: person.data.first_name,
        location: { name: loc.data.name, address: [loc.data.address, [loc.data.city, [loc.data.state, loc.data.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ') },
        role: asg.data.role_label,
        report,
        report_at: c.report_at, zone,
        shifts,
        status: confirmStatus({ ...c, opened_at: c.opened_at ?? 'now' }),
        // The shift on the roster entry (staff set it, or the worker picked it earlier) is shown, not asked again.
        shift_choice: asg.data.shift_choice ?? c.shift_choice,
        shift_set: !!asg.data.shift_choice,
        needs_ride: c.needs_ride,
        info_saved: !!c.info_saved_at,
        checkin: checkinOut,
        profile: {
          shirt_size: person.data.shirt_size, pants_waist: person.data.pants_waist, pants_length: person.data.pants_length, boot_size: person.data.boot_size,
          own_ppe: person.data.own_ppe ?? [], emergency_name: contact.data?.[0]?.contact_name ?? '', emergency_phone: contact.data?.[0]?.phone ?? '',
        },
      });
    }

    if (c.declined_at) return json({ error: 'declined' }, 409);
    const now = new Date().toISOString();
    const who = [person.data.first_name, person.data.last_name].filter(Boolean).join(' ');
    const alertStaff = async (title: string, message: string, type: string, key: string) => {
      const staff = await db.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
      if (staff.error) { console.error('staff lookup failed', staff.error.code); return; }
      const rows = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({ user_id, title, message, notification_type: type, is_read: false, priority: 'high',
        link_url: `/projects/${loc.data!.project_id}/locations/${loc.data!.id}?tab=crew`, related_id: c.id, group_key: key }));
      if (rows.length) { const n = await db.from('admin_notifications').insert(rows); if (n.error) console.error('staff alert failed', n.error.code); }
    };

    if (v.action === 'request_back') {
      if (!checkin || !missed) return json({ error: 'not_available' }, 409);
      if (!checkin.reinstate_requested_at) {
        const u = await db.from('assignment_checkins').update({ reinstate_requested_at: now, updated_at: now }).eq('id', checkin.id);
        if (u.error) throw u.error;
        await alertStaff(`Wants back in: ${who}`, `${who} was unassigned from the project at ${loc.data.name} for not checking in and asks to be put back.`, 'checkin', `checkin_back_${checkin.id}`);
      }
      return json({ ok: true, back_requested: true });
    }
    if (ended) return json({ error: 'expired' }, 410);

    if (v.action === 'checkin') {
      if (!checkin) return json({ error: 'not_available' }, 409);
      // Check-in also needs onboarding finished.
      if (asg.data.status === 'pending') return json({ error: 'onboarding_required' }, 409);
      // Someone staff approved back onto the roster ("kept") presses the same "I'm coming".
      if (!['booked', 'checked_in', 'kept'].includes(checkin.status)) return json({ error: 'not_available' }, 409);
      // Terms come first (owner Dec 12 2026): no check-in is recorded until the worker accepted the current Terms on their assignment page.
      if (checkin.status !== 'checked_in') {
        const g = await db.rpc('_profile_gaps_core', { p_type: 'personnel', p_id: c.personnel_id, p_posting_id: null });
        if (g.error) throw g.error;
        if (((g.data ?? []) as { gap: string }[]).some((x) => x.gap === 'terms')) return json({ error: 'terms_required' }, 409);
      }
      const u = await db.from('assignment_checkins').update({ status: 'checked_in', checked_in_at: checkin.status === 'checked_in' ? undefined : now, checked_in_via: 'link',
        updated_at: now }) /* ride and lodging are no longer asked: past answers stay, nothing new is stored */.eq('id', checkin.id).in('status', ['booked', 'checked_in', 'kept']);
      if (u.error) throw u.error;
      const r = await db.from('assignment_confirmations').update({ received_at: c.received_at ?? now, opened_at: c.opened_at ?? now, updated_at: now }).eq('id', c.id);
      if (r.error) throw r.error;
      return json({ ok: true, status: 'checked_in' });
    }
    if (v.action === 'on_my_way') {
      // The time is what the worker typed. Nothing is tracked or calculated. On a site without check-in it is kept
      // on the arrival record, which exists once an arrival link was sent.
      const arrs = await db.from('assignment_arrivals').select('id,report_at,arrived_at').eq('location_assignment_id', c.location_assignment_id).order('work_date', { ascending: false }).limit(1);
      if (arrs.error) throw arrs.error;
      const arr = { data: arrs.data?.[0] ?? null };
      const ok = onMyWayAllowed({ checkinStatus: checkin?.status ?? null, startAt: checkin?.start_at ?? null, reportAt: arr.data?.report_at ?? null, hasArrival: !!arr.data, arrived: !!arr.data?.arrived_at }, Date.now());
      if (ok !== 'ok') return json({ error: ok }, 409);
      const etaAt = new Date(Date.now() + v.eta_minutes * 60_000).toISOString();
      if (checkin) { const u = await db.from('assignment_checkins').update({ on_my_way_at: now, eta_minutes: v.eta_minutes, updated_at: now }).eq('id', checkin.id); if (u.error) throw u.error; }
      if (arr.data) { const u = await db.from('assignment_arrivals').update({ eta_at: etaAt, updated_at: now }).eq('id', arr.data.id); if (u.error) throw u.error; }
      return json({ ok: true, on_my_way: true, eta_at: etaAt });
    }

    if (v.action === 'receive') {
      // A shift already on the roster entry stands: the worker can pick only while it is not set.
      const shift = asg.data.shift_choice ?? (shifts.length > 1 ? v.shift : 'day');
      if (!shift) return json({ error: 'shift_required' }, 400);
      const u = await db.from('assignment_confirmations').update({ received_at: c.received_at ?? now, opened_at: c.opened_at ?? now, shift_choice: shift, updated_at: now }).eq('id', c.id);
      if (u.error) throw u.error;
      const a = await db.from('location_assignments').update({ shift_choice: shift }).eq('id', asg.data.id);
      if (a.error) throw a.error;
      return json({ ok: true, status: 'confirmed', shift_choice: shift });
    }

    if (v.action === 'save') {
      // Only what was answered is written: the card asks just for what is missing, so nothing on file is blanked.
      const gear = gearPatch(v as Record<string, unknown>);
      if (Object.keys(gear).length) { const p = await db.from('personnel').update({ ...gear, gear_updated_at: now }).eq('id', c.personnel_id); if (p.error) throw p.error; }
      const u = await db.from('assignment_confirmations').update({ info_saved_at: now, updated_at: now }).eq('id', c.id);
      if (u.error) throw u.error;
      const name = (v.emergency_name ?? '').trim(), digits = (v.emergency_phone ?? '').replace(/\D/g, '');
      const phone = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
      if (name && phone.length === 10) {
        const cur = await db.from('emergency_contacts').select('id').eq('personnel_id', c.personnel_id).order('is_primary', { ascending: false }).order('created_at').limit(1);
        if (cur.error) throw cur.error;
        const w = cur.data?.[0]
          ? await db.from('emergency_contacts').update({ contact_name: name, phone, updated_at: now }).eq('id', cur.data[0].id)
          : await db.from('emergency_contacts').insert({ personnel_id: c.personnel_id, contact_name: name, phone, is_primary: true });
        if (w.error) throw w.error;
      }
      return json({ ok: true });
    }

    // decline: tell staff, and free the slot only when the person never worked a day at this site
    // (worked days keep their assignment period; staff end it from the day list).
    const reason = ((v as { reason?: string }).reason ?? '').trim();
    const worked = await db.from('personnel_location_trail').select('visit_personnel_id').eq('location_id', c.location_id).eq('personnel_id', c.personnel_id).limit(1);
    if (worked.error) throw worked.error;
    const freed = !worked.data?.length;
    const d = await db.from('assignment_confirmations').update({ declined_at: now, decline_reason: reason || null, opened_at: c.opened_at ?? now, updated_at: now }).eq('id', c.id).is('declined_at', null);
    if (d.error) throw d.error;
    // "Can't make it" on a check-in: recorded on it and in the activity log.
    if (checkin && ['booked', 'checked_in', 'kept'].includes(checkin.status)) {
      const k = await db.from('assignment_checkins').update({ status: 'cant_make_it', cant_reason: reason || null, updated_at: now }).eq('id', checkin.id);
      if (k.error) throw k.error;
      const log = await db.from('audit_logs').insert({ user_email: 'worker link', action_type: 'checkin_cant_make_it', resource_type: 'personnel', resource_id: c.personnel_id,
        changes_before: { status: checkin.status }, changes_after: { status: 'cant_make_it', slot_freed: freed }, metadata: { personnel_name: who, location_id: loc.data.id, location_name: loc.data.name, checkin_id: checkin.id }, success: true });
      if (log.error) console.error('decline log failed', log.error.code);
    }
    if (freed) {
      const a = await db.from('location_assignments').update({ status: 'unassigned', unassigned_at: now }).eq('id', asg.data.id).in('status', ['active', 'pending']);
      if (a.error) throw a.error;
    }
    const staff = await db.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
    if (staff.error) throw staff.error;
    const rows = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({
      user_id, title: `Can't make it: ${who}`,
      message: `${who} can't make it to ${loc.data!.name}${c.report_at ? ` (${localStamp(c.report_at, zone)})` : ''}.${reason ? ` Reason: ${reason}.` : ''} ${freed ? 'Their slot is open again.' : 'They have worked days here, so they were not removed — review the day list.'}`,
      notification_type: 'assignment_declined', is_read: false, priority: 'high',
      link_url: `/projects/${loc.data!.project_id}/locations/${loc.data!.id}?tab=crew&view=day`, related_id: c.id, group_key: `assignment_declined_${c.id}`,
    }));
    if (rows.length) { const n = await db.from('admin_notifications').insert(rows); if (n.error) console.error('decline alert failed', n.error.code); }
    return json({ ok: true, status: 'declined', freed });
  } catch (e) {
    console.error('assignment-confirm failed', (e as { code?: string; message?: string })?.code ?? (e as Error)?.message);
    return json({ error: 'unavailable' }, 500);
  }
});
