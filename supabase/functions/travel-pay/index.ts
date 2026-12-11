// Travel time, office only: the staff review of a trip. Workers never call this (their side is commute-log).
// A trip never counts for pay until an admin or manager approves it here; the rate and amount are frozen at approval
// in travel_trip_pay (admin, manager and accounting only). Worked hours, punches and time entries are not touched.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { requireCaller, MANAGER_ROLES, ADMIN_ROLES } from '../_shared/requireCaller.ts';
import { payAmount, payableMinutes, travelRate } from '../_shared/travelPay.ts';
import { closeStaleTrips, loadRule } from '../_shared/travelRun.ts';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('review'), trip_id: z.string().uuid(), decision: z.enum(['approve', 'reject']), minutes: z.number().int().min(1).max(600).optional(), note: z.string().trim().max(300).optional() }),
  z.object({ action: z.literal('mark_billed'), trip_ids: z.array(z.string().uuid()).min(1).max(200), vendor_bill_id: z.string().uuid() }),
  z.object({ action: z.literal('close_stale') }),
]);
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
    const v = parsed.data, db = service();
    const roles = v.action === 'close_stale' ? ADMIN_ROLES : v.action === 'mark_billed' ? [...MANAGER_ROLES, 'accounting'] : MANAGER_ROLES;
    const caller = await requireCaller(req, roles);
    if (caller instanceof Response) return caller;
    const now = new Date().toISOString();

    if (v.action === 'close_stale') return json({ ok: true, ...(await closeStaleTrips(db, Date.now(), false)) });

    if (v.action === 'mark_billed') {
      const u = await db.from('travel_trips').update({ vendor_bill_id: v.vendor_bill_id, updated_at: now }).in('id', v.trip_ids).eq('status', 'approved').is('vendor_bill_id', null).is('payment_id', null).select('id');
      if (u.error) throw u.error;
      return json({ ok: true, marked: u.data?.length ?? 0 });
    }

    // review
    const t = await db.from('travel_trips').select('*').eq('id', v.trip_id).maybeSingle();
    if (t.error) throw t.error;
    const trip = t.data as Row | null;
    if (!trip || !trip.for_review) return json({ error: 'not_found' }, 404); // plain commute times are not Travel lines
    if (trip.status === 'open') return json({ error: 'still_open' }, 409);
    if (trip.vendor_bill_id || trip.payment_id) return json({ error: 'exported' }, 409); // already on a bill or payment: change it there
    const [person, loc] = await Promise.all([
      db.from('personnel').select('id,first_name,last_name,pay_rate,hourly_rate').eq('id', trip.personnel_id).maybeSingle(),
      db.from('project_locations').select('id,name,project_id').eq('id', trip.location_id).maybeSingle(),
    ]);
    if (person.error) throw person.error; if (loc.error) throw loc.error;
    if (!person.data || !loc.data) return json({ error: 'not_found' }, 404);
    const who = [person.data.first_name, person.data.last_name].filter(Boolean).join(' ');
    const audit = async (after: Row) => {
      const staff = caller.uid ? await db.auth.admin.getUserById(caller.uid) : null;
      const log = await db.from('audit_logs').insert({ user_id: caller.uid, user_email: staff?.data?.user?.email ?? 'system', action_type: `travel_trip_${v.decision}`, resource_type: 'personnel', resource_id: trip.personnel_id,
        changes_before: { status: trip.status, approved_minutes: trip.approved_minutes, payable_minutes: trip.payable_minutes }, changes_after: after,
        metadata: { personnel_name: who, location_id: loc.data!.id, location_name: loc.data!.name, trip_id: trip.id, work_date: trip.work_date, direction: trip.direction, note: v.note ?? null }, success: true });
      if (log.error) console.error('[travel-pay] audit failed', log.error.code, log.error.message);
    };
    const base = { reviewed_by: caller.uid, reviewed_at: now, review_note: v.note ?? null, updated_at: now };

    if (v.decision === 'reject') {
      const u = await db.from('travel_trips').update({ ...base, status: 'rejected', approved_minutes: null, payable_minutes: 0 }).eq('id', trip.id).is('vendor_bill_id', null).is('payment_id', null);
      if (u.error) throw u.error;
      const d = await db.from('travel_trip_pay').delete().eq('trip_id', trip.id);
      if (d.error) throw d.error;
      await audit({ status: 'rejected' });
      return json({ ok: true, status: 'rejected' });
    }
    const rule = await loadRule(db, loc.data);
    if (!rule) return json({ error: 'rule_off' }, 409);             // travel time is not switched on for this site
    const minutes = v.minutes ?? trip.minutes;
    if (minutes == null) return json({ error: 'minutes_required' }, 409); // a trip with no end needs the time typed by staff
    const rate = travelRate(rule, person.data);
    if (rate == null) return json({ error: 'no_rate' }, 409);
    const others = await db.from('travel_trips').select('payable_minutes').eq('personnel_id', trip.personnel_id).eq('work_date', trip.work_date).eq('status', 'approved').neq('id', trip.id);
    if (others.error) throw others.error;
    const payable = payableMinutes({ approvedMin: minutes, rule, alreadyPayableToday: (others.data ?? []).reduce((n: number, r: Row) => n + (r.payable_minutes ?? 0), 0) });
    const u = await db.from('travel_trips').update({ ...base, status: 'approved', approved_minutes: minutes, payable_minutes: payable }).eq('id', trip.id).is('vendor_bill_id', null).is('payment_id', null);
    if (u.error) throw u.error;
    const pay = await db.from('travel_trip_pay').upsert({ trip_id: trip.id, rate, amount: payAmount(payable, rate), rate_source: rule.rate_source, pay_basis: rule.pay_basis, threshold_minutes: rule.threshold_minutes, created_at: now }, { onConflict: 'trip_id' });
    if (pay.error) throw pay.error;
    await audit({ status: 'approved', approved_minutes: minutes, payable_minutes: payable });
    return json({ ok: true, status: 'approved', approved_minutes: minutes, payable_minutes: payable });
  } catch (e) {
    console.error('travel-pay failed', (e as { code?: string; message?: string })?.code ?? (e as Error)?.message);
    return json({ error: 'unavailable' }, 500);
  }
});
