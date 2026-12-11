// The worker help bot's lookups. They take NO arguments: the person is always the signed-in worker, resolved on
// the server from their session. Nothing here returns another person, an address, a rate or a link token.
import type { ToolDef } from './claude.ts';
// deno-lint-ignore no-explicit-any
type Db = any;
type Out = Record<string, unknown>;
export type Worker = { id: string; first_name: string | null; last_name: string | null; phone: string | null; email: string | null };
const none: ToolDef['input_schema'] = { type: 'object', properties: {}, additionalProperties: false };
export const WORKER_TOOLS: ToolDef[] = [
  { name: 'my_onboarding', description: "The signed-in worker's own onboarding status, what is done and what is next.", input_schema: none },
  { name: 'my_assignment', description: "The signed-in worker's own current site assignment: site name, city, report date and time, and today's arrival status.", input_schema: none },
  { name: 'my_messages', description: "Whether the signed-in worker's own recent texts, emails and confirmation codes were sent.", input_schema: none },
];
const ok = <T>(r: { data: T | null; error: { message: string } | null }): T | null => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function runWorkerTool(svc: Db, me: Worker, tool: string): Promise<Out> {
  const pid = me.id;
  if (tool === 'my_onboarding') {
    const p = ok<Out>(await svc.from('personnel').select('onboarding_status, onboarding_completed_at, phone_verified_at, w9_signed_at, direct_deposit_signed_at, ica_signed_at, terms_accepted_at, shirt_size, boot_size, employer_customer_id').eq('id', pid).maybeSingle());
    const t = ok<Out[]>(await svc.from('personnel_onboarding_tokens').select('created_at, expires_at, used_at, revoked_at, sent_via').eq('personnel_id', pid).order('created_at', { ascending: false }).limit(1)) ?? [];
    const link = t[0], live = !!link && !link.used_at && !link.revoked_at && new Date(link.expires_at as string).getTime() > Date.now();
    const done = p?.onboarding_status === 'completed';
    return { status: p?.onboarding_status ?? 'not started', completed_at: p?.onboarding_completed_at ?? null,
      done: { phone_confirmed: !!p?.phone_verified_at, tax_form: !!p?.w9_signed_at, direct_deposit: !!p?.direct_deposit_signed_at, agreement: !!p?.ica_signed_at, terms: !!p?.terms_accepted_at, sizes: !!(p?.shirt_size && p?.boot_size) },
      onboarding_link: link ? { sent_by: link.sent_via, sent_at: link.created_at, still_valid: live, expires_at: link.expires_at } : null,
      next_step: done ? 'Onboarding is complete. Nothing else is needed.' : p?.employer_customer_id ? 'Their employer handles onboarding paperwork.' : live ? 'Open the personal onboarding link that was sent by text or email and finish the remaining steps.' : 'There is no valid onboarding link. Ask staff for a new one (Ask staff to call me).' };
  }
  if (tool === 'my_assignment') {
    const a = ok<Out[]>(await svc.from('location_assignments').select('id, status, role_label, shift_choice, report_date, assigned_at, location:project_locations(id, name, city, state, status, timezone, day_shift_start, night_shift_start, mobe_date)').eq('personnel_id', pid).in('status', ['active', 'pending']).order('assigned_at', { ascending: false }).limit(3)) ?? [];
    if (!a.length) return { assignment: null, note: 'No current site assignment.' };
    const ids = a.map((x) => x.id);
    const arr = ok<Out[]>(await svc.from('assignment_arrivals').select('location_assignment_id, work_date, report_at, departed_at, eta_at, arrived_at').in('location_assignment_id', ids).order('created_at', { ascending: false }).limit(3)) ?? [];
    return { assignments: a.map((x) => { const l = x.location as Out | null; const ar = arr.find((r) => r.location_assignment_id === x.id);
      return { site: l?.name, city: l?.city, state: l?.state, site_status: l?.status, status: x.status === 'pending' ? 'waiting for onboarding to be finished' : 'active', position: x.role_label,
        report_date: x.report_date ?? l?.mobe_date ?? null, report_time: (x.shift_choice === 'night' ? l?.night_shift_start : l?.day_shift_start) ?? null, time_zone: l?.timezone ?? null,
        latest_trip: ar ? { day: ar.work_date, left_at: ar.departed_at, expected_arrival: ar.eta_at, arrived_at: ar.arrived_at } : null }; }),
      directions: 'Open the arrival link that was sent to you and tap "Start route". The address is not shown here.' };
  }
  if (tool === 'my_messages') {
    const contacts = [String(me.phone ?? '').replace(/\D/g, '').slice(-10), String(me.email ?? '').trim().toLowerCase()].filter((x) => x.length >= 6);
    const [wm, sms, codes] = await Promise.all([
      svc.from('worker_messages').select('kind, channel, status, created_at').eq('personnel_id', pid).order('created_at', { ascending: false }).limit(5),
      svc.from('messages').select('message_type, status, created_at').eq('recipient_id', pid).neq('direction', 'inbound').order('created_at', { ascending: false }).limit(5),
      contacts.length ? svc.from('contact_verification_codes').select('contact_type, send_status, created_at, verified_at').in('contact', contacts).order('created_at', { ascending: false }).limit(3) : { data: [], error: null },
    ]);
    return { recent_messages: [...(ok<Out[]>(wm) ?? []), ...(ok<Out[]>(sms) ?? [])], recent_codes: (ok<Out[]>(codes as never) ?? []).map((c) => ({ sent_to: c.contact_type, status: c.send_status, at: c.created_at, confirmed: !!c.verified_at })) };
  }
  return { error: 'Unknown lookup' };
}
