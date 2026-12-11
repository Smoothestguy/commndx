// Commute logging for the signed-in worker's own profile: their "Commute logging" switch and their own commute
// times. The record is found from the sign-in; no id is accepted from the browser. Nothing about review, thresholds
// or pay is read or returned here.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { requireCaller } from '../_shared/requireCaller.ts';
import { workerTrip } from '../_shared/commute.ts';
import { setTracking, TRIP_WORKER } from '../_shared/travelRun.ts';
import { commuteApplies, personKind } from '../_shared/recruitingGate.ts';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('my') }),
  z.object({ action: z.literal('my_toggle'), on: z.boolean() }),
]);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
    const v = parsed.data, db = service();
    const caller = await requireCaller(req, 'signed_in');
    if (caller instanceof Response) return caller;
    if (!caller.uid) return json({ error: 'Sign in required' }, 401);
    const me = await db.from('personnel').select('id,first_name,last_name,travel_tracking').eq('user_id', caller.uid).maybeSingle();
    if (me.error) throw me.error;
    if (!me.data) return json({ ok: true, worker: false, on: false, trips: [] });
    if (!commuteApplies(await personKind(db, me.data.id))) return json({ ok: true, worker: false, on: false, trips: [] });
    let on = !!me.data.travel_tracking;
    if (v.action === 'my_toggle' && on !== v.on) {
      // Off from the profile also counts as "no" on the sites they are on now, so those links do not ask again.
      const asg = v.on ? { data: [], error: null } : await db.from('location_assignments').select('id').eq('personnel_id', me.data.id).in('status', ['active', 'pending']);
      if (asg.error) throw asg.error;
      await setTracking(db, me.data, v.on, 'worker app', (asg.data ?? []).map((a: { id: string }) => a.id));
      on = v.on;
    }
    const trips = await db.from('travel_trips').select(`${TRIP_WORKER},location:location_id(name)`).eq('personnel_id', me.data.id).order('departed_at', { ascending: false }).limit(20);
    if (trips.error) throw trips.error;
    return json({ ok: true, worker: true, on, trips: (trips.data ?? []).map(workerTrip) });
  } catch (e) {
    console.error('commute-log failed', (e as { code?: string; message?: string })?.code ?? (e as Error)?.message);
    return json({ error: 'unavailable' }, 500);
  }
});
