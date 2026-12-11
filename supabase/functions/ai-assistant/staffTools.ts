// Read-only lookups for the staff assistant. Every query names its columns (never "*"), runs as the signed-in
// staff member so the existing access rules apply, and returns a "link" to the record. The few logs that no
// signed-in person can read (code sends, remembered phones) are read with server rights only after the
// admin/manager check in index.ts, and never include the code, its hash or a link token.
import { cleanTerm, isUuid, safePath } from '../_shared/aiAssistant.ts';
import { personKind } from '../_shared/recruitingGate.ts';
import type { ToolDef } from './claude.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
export type Ctx = { user: Db; svc: Db };
type Out = Record<string, unknown>;
const KIND = { contract: 'our contract labor', agency: 'agency personnel', customer: 'customer personnel', office: 'office staff' } as const;
const name = (p: { first_name?: string | null; last_name?: string | null } | null | undefined) => [p?.first_name, p?.last_name].filter(Boolean).join(' ').trim();
const siteLink = (l: { id: string; project_id: string }) => `/projects/${l.project_id}/locations/${l.id}?tab=crew`;
const rows = <T>(r: { data: T[] | null; error: { message: string } | null }): T[] => { if (r.error) throw new Error(r.error.message); return r.data ?? []; };
const days = (v: unknown, def: number, max: number) => Math.min(max, Math.max(1, Number.isFinite(Number(v)) ? Math.round(Number(v)) : def));
const since = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();

const obj = (properties: Record<string, unknown>, required: string[] = []): ToolDef['input_schema'] => ({ type: 'object', properties, required, additionalProperties: false });
export const STAFF_TOOLS: ToolDef[] = [
  { name: 'find_person', description: 'Find workers (personnel) and applicants by name, phone or email. Returns ids and links. Use this first when a person is named.', input_schema: obj({ query: { type: 'string', description: 'Name, phone digits or email' } }, ['query']) },
  { name: 'person_summary', description: 'Everything about one worker: type, onboarding status and steps done, onboarding links (dates only), site assignments, arrivals and check-ins, last clock-ins, message delivery statuses, code send statuses (never the code), onboarding failures and duplicate flags.', input_schema: obj({ personnel_id: { type: 'string', description: 'Personnel id from find_person' } }, ['personnel_id']) },
  { name: 'find_site', description: 'Find sites (locations) by name, number or city.', input_schema: obj({ query: { type: 'string' } }, ['query']) },
  { name: 'site_roster_today', description: 'The roster of one site with each person\'s status today: booked, checked in, arrived, on the way, late, not left, pending onboarding.', input_schema: obj({ location_id: { type: 'string', description: 'Location id from find_site' } }, ['location_id']) },
  { name: 'hours_summary', description: 'Hours by person for one week (Monday to Sunday). Give a person or a site, or neither for the top totals.', input_schema: obj({ week_start: { type: 'string', description: 'Monday of the week, YYYY-MM-DD' }, personnel_id: { type: 'string' }, location_id: { type: 'string' } }, ['week_start']) },
  { name: 'onboarding_problems', description: 'Log of onboarding codes that could not be sent: who, which step, why, when.', input_schema: obj({ days: { type: 'number', description: 'How many days back (default 7)' } }) },
  { name: 'watch_log', description: 'What the watcher flagged (onboarding, late or missing arrivals, failed messages, clock anomalies, closed sites) plus system watchdog alerts.', input_schema: obj({ days: { type: 'number', description: 'How many days back (default 3)' } }) },
  { name: 'audit_trail', description: 'Who changed a record and when. Give the record id (person, site, project, application).', input_schema: obj({ resource_id: { type: 'string' }, days: { type: 'number', description: 'How many days back (default 30)' } }, ['resource_id']) },
  { name: 'postings', description: 'Job postings with how many applications each has by status.', input_schema: obj({ open_only: { type: 'boolean' } }) },
  { name: 'navigate_to', description: 'Open a page of the app for the user. Use only when they ask to go somewhere.', input_schema: obj({ path: { type: 'string', description: 'In-app path starting with /' } }, ['path']) },
];

const PERSON = 'id, personnel_number, first_name, last_name, phone, email, status, onboarding_status, onboarding_completed_at, merged_into_id';
const PERSON_FULL = `${PERSON}, alt_phone, alt_email, phone_verified_at, phone_verified_source, email_verified_at, email_bounced_at, sms_consent_at, sms_opted_out, w9_signed_at, direct_deposit_signed_at, ica_signed_at, terms_accepted_at, i9_completed_at, shirt_size, boot_size, vendor_id, employer_customer_id, applicant_id, merged_at, created_at, updated_at`;

async function findPerson(c: Ctx, a: Out): Promise<Out> {
  const q = cleanTerm(a.query); if (q.length < 2) return { error: 'Give a name, phone or email.' };
  const digits = q.replace(/\D/g, '');
  const words = q.split(' ').filter((w) => w.length > 1).slice(0, 3);
  const filter = digits.length >= 4 ? `phone.ilike.%${digits.slice(-10)}%` : q.includes('@') ? `email.ilike.%${q}%`
    : words.length >= 2 ? `and(first_name.ilike.%${words[0]}%,last_name.ilike.%${words[words.length - 1]}%),and(first_name.ilike.%${words[words.length - 1]}%,last_name.ilike.%${words[0]}%)`
    : `first_name.ilike.%${q}%,last_name.ilike.%${q}%`;
  const [p, ap] = await Promise.all([
    c.user.from('personnel').select(PERSON).or(filter).limit(8),
    c.user.from('applicants').select('id, first_name, last_name, phone, email, status, created_at, merged_into_id').or(filter).limit(8),
  ]);
  return {
    personnel: rows<Out>(p).map((r) => ({ ...r, name: name(r), archived_duplicate: !!r.merged_into_id, link: `/personnel/${r.id}` })),
    applicants: rows<Out>(ap).map((r) => ({ ...r, name: name(r), link: '/staffing/applications' })),
  };
}

async function personSummary(c: Ctx, a: Out): Promise<Out> {
  if (!isUuid(a.personnel_id)) return { error: 'Use find_person first to get the personnel id.' };
  const id = a.personnel_id;
  const pr = await c.user.from('personnel').select(PERSON_FULL).eq('id', id).maybeSingle();
  if (pr.error) throw new Error(pr.error.message);
  const p = pr.data; if (!p) return { error: 'No such person, or you cannot see them.' };
  const contacts = [String(p.phone ?? '').replace(/\D/g, '').slice(-10), String(p.email ?? '').trim().toLowerCase(), String(p.alt_phone ?? '').replace(/\D/g, '').slice(-10), String(p.alt_email ?? '').trim().toLowerCase()].filter((x) => x.length >= 6);
  const [kind, links, asg, arrivals, checkins, punches, wm, sms, mail, fails, review, merged, codes, linkCodes, devices] = await Promise.all([
    personKind(c.svc, id).catch(() => null),
    c.user.from('personnel_onboarding_tokens').select('created_at, expires_at, used_at, revoked_at, revoke_reason, sent_via, first_opened_at').eq('personnel_id', id).order('created_at', { ascending: false }).limit(3),
    c.user.from('location_assignments').select('id, status, role_label, assigned_at, unassigned_at, report_date, location:project_locations(id, name, city, state, status, project_id)').eq('personnel_id', id).order('assigned_at', { ascending: false }).limit(8),
    c.user.from('assignment_arrivals').select('work_date, report_at, departed_at, eta_at, arrived_at, in_geofence, off_site_reason').eq('personnel_id', id).order('created_at', { ascending: false }).limit(3),
    c.user.from('assignment_checkins').select('start_date, status, checked_in_at, checked_in_via, on_my_way_at, cant_reason, unassigned_at, kept_at').eq('personnel_id', id).order('created_at', { ascending: false }).limit(3),
    c.user.from('visit_personnel').select('checked_in_at, checked_out_at, late_minutes, auto_closed_at').eq('personnel_id', id).order('checked_in_at', { ascending: false }).limit(3),
    c.user.from('worker_messages').select('kind, channel, status, error, created_at, status_at').eq('personnel_id', id).order('created_at', { ascending: false }).limit(8),
    c.user.from('messages').select('message_type, status, error_message, direction, created_at').eq('recipient_id', id).order('created_at', { ascending: false }).limit(8),
    c.user.from('onboarding_email_deliveries').select('sent_at, last_event, final_status').eq('personnel_id', id).order('sent_at', { ascending: false }).limit(3),
    c.user.from('onboarding_code_failures').select('step, contact_type, reason, detail, notified_at, created_at').eq('personnel_id', id).order('created_at', { ascending: false }).limit(10),
    c.user.from('contact_review_items').select('source, reason, status, decision, created_at').eq('matched_entity_id', id).order('created_at', { ascending: false }).limit(5),
    c.user.from('personnel').select('id, personnel_number, first_name, last_name, merged_at').eq('merged_into_id', id).limit(5),
    contacts.length ? c.svc.from('contact_verification_codes').select('purpose, contact_type, send_status, attempts, created_at, verified_at, consumed_at, expires_at').in('contact', contacts).order('created_at', { ascending: false }).limit(8) : { data: [], error: null },
    contacts.length ? c.svc.from('link_codes').select('link_kind, contact_type, send_status, attempts, created_at, verified_at').in('contact', contacts).order('created_at', { ascending: false }).limit(8) : { data: [], error: null },
    contacts.length ? c.svc.from('link_devices').select('link_kind, contact_type, created_at, last_used_at, expires_at').in('contact', contacts).order('created_at', { ascending: false }).limit(5) : { data: [], error: null },
  ]);
  return {
    person: { id: p.id, name: name(p), personnel_number: p.personnel_number, phone: p.phone, email: p.email, alternate_phone: p.alt_phone, alternate_email: p.alt_email, status: p.status, archived_duplicate_of: p.merged_into_id, created_at: p.created_at, link: `/personnel/${p.id}` },
    type: kind ? KIND[kind as keyof typeof KIND] ?? kind : 'unknown',
    onboarding: {
      status: p.onboarding_status, completed_at: p.onboarding_completed_at,
      steps_done: { phone_confirmed: !!p.phone_verified_at, phone_confirmed_by: p.phone_verified_source, email_confirmed: !!p.email_verified_at, tax_form: !!p.w9_signed_at, direct_deposit: !!p.direct_deposit_signed_at, agreement: !!p.ica_signed_at, terms: !!p.terms_accepted_at, work_eligibility_form: !!p.i9_completed_at, sizes: !!(p.shirt_size && p.boot_size) },
      links_sent: rows<Out>(links), email_deliveries: rows<Out>(mail), text_consent: !!p.sms_consent_at, texts_turned_off: !!p.sms_opted_out, email_bounced_at: p.email_bounced_at,
      note: 'Which step the person is on is kept only in their own browser, so it is not known here until they finish.',
    },
    assignments: rows<Out>(asg).map((r) => { const l = r.location as { id: string; project_id: string } | null; return { ...r, link: l ? siteLink(l) : null }; }),
    arrivals: rows<Out>(arrivals), first_day_checkins: rows<Out>(checkins), last_clock_ins: rows<Out>(punches),
    messages: { worker_messages: rows<Out>(wm), texts: rows<Out>(sms) },
    code_sends: rows<Out>(codes as never), link_code_sends: rows<Out>(linkCodes as never), remembered_phones: rows<Out>(devices as never),
    onboarding_failures: rows<Out>(fails),
    duplicates: { flagged: rows<Out>(review), archived_records_merged_into_this_one: rows<Out>(merged).map((r) => ({ ...r, name: name(r), link: `/personnel/${r.id}` })) },
  };
}

async function findSite(c: Ctx, a: Out): Promise<Out> {
  const q = cleanTerm(a.query); if (q.length < 2) return { error: 'Give a site name, number or city.' };
  const r = await c.user.from('project_locations').select('id, name, project_number, city, state, status, project_id, mobe_date, demobe_date, day_shift_start, night_shift_start, timezone, checkin_enabled, project:projects(name)')
    .or(`name.ilike.%${q}%,project_number.ilike.%${q}%,city.ilike.%${q}%`).limit(8);
  return { sites: rows<Out>(r).map((l) => ({ ...l, link: siteLink(l as { id: string; project_id: string }) })) };
}

async function siteRoster(c: Ctx, a: Out): Promise<Out> {
  if (!isUuid(a.location_id)) return { error: 'Use find_site first to get the location id.' };
  const lr = await c.user.from('project_locations').select('id, name, city, state, status, project_id, timezone, day_shift_start, night_shift_start').eq('id', a.location_id).maybeSingle();
  if (lr.error) throw new Error(lr.error.message);
  const l = lr.data; if (!l) return { error: 'No such site, or you cannot see it.' };
  const now = Date.now(), recent = new Date(now - 18 * 3600_000).toISOString();
  const [asg, arr, visits] = await Promise.all([
    c.user.from('location_assignments').select('personnel_id, status, role_label, shift_choice, report_date, person:personnel(id, first_name, last_name, personnel_number, onboarding_status)').eq('location_id', l.id).in('status', ['active', 'pending']).limit(300),
    c.user.from('assignment_arrivals').select('personnel_id, report_at, departed_at, eta_at, arrived_at, leave_by_at').eq('location_id', l.id).gte('report_at', recent).limit(300),
    c.user.from('location_visits').select('id, check_in_at, visit_personnel(personnel_id, checked_in_at, checked_out_at, late_minutes)').eq('location_id', l.id).gte('check_in_at', recent).limit(100),
  ]);
  const arrival = new Map(rows<Out>(arr).map((r) => [r.personnel_id as string, r]));
  const punch = new Map<string, Out>();
  for (const v of rows<Out>(visits)) for (const vp of (v.visit_personnel as Out[] | null) ?? []) punch.set(vp.personnel_id as string, vp);
  const count: Record<string, number> = {};
  const people = rows<Out>(asg).map((r) => {
    const pid = r.personnel_id as string, ar = arrival.get(pid), vp = punch.get(pid), person = r.person as Out | null;
    const t = (v: unknown) => (v ? new Date(v as string).getTime() : 0);
    const status = vp ? (vp.checked_out_at ? 'checked out' : 'checked in') : r.status === 'pending' ? 'pending onboarding'
      : ar?.arrived_at ? 'arrived' : ar?.departed_at ? (t(ar.eta_at) > t(ar.report_at) ? 'late' : 'on the way')
      : ar?.leave_by_at && t(ar.leave_by_at) + 15 * 60_000 < now ? 'not left' : 'booked';
    count[status] = (count[status] ?? 0) + 1;
    return { name: name(person as never), personnel_number: person?.personnel_number, role: r.role_label, shift: r.shift_choice, status, late_minutes: vp?.late_minutes ?? null, report_time: ar?.report_at ?? null, expected_arrival: ar?.eta_at ?? null, arrived_at: ar?.arrived_at ?? null, checked_in_at: vp?.checked_in_at ?? null, link: `/personnel/${pid}` };
  });
  return { site: { name: l.name, city: l.city, state: l.state, status: l.status, timezone: l.timezone, link: siteLink(l) }, window: 'last 18 hours', counts: count, people };
}

async function hoursSummary(c: Ctx, a: Out): Promise<Out> {
  const ws = String(a.week_start ?? ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(ws)) return { error: 'week_start must be YYYY-MM-DD.' };
  const end = new Date(Date.parse(ws + 'T00:00:00Z') + 6 * 86400_000).toISOString().slice(0, 10);
  let q = c.user.from('time_entries').select('personnel_id, entry_date, hours, regular_hours, overtime_hours, location_id').gte('entry_date', ws).lte('entry_date', end).is('voided_at', null).not('personnel_id', 'is', null).limit(3000);
  if (isUuid(a.personnel_id)) q = q.eq('personnel_id', a.personnel_id);
  if (isUuid(a.location_id)) q = q.eq('location_id', a.location_id);
  const by = new Map<string, { total: number; overtime: number; days: Record<string, number> }>();
  for (const r of rows<Out>(await q)) {
    const x = by.get(r.personnel_id as string) ?? { total: 0, overtime: 0, days: {} };
    x.total += Number(r.hours ?? 0); x.overtime += Number(r.overtime_hours ?? 0); x.days[r.entry_date as string] = (x.days[r.entry_date as string] ?? 0) + Number(r.hours ?? 0);
    by.set(r.personnel_id as string, x);
  }
  const top = [...by.entries()].sort((x, y) => y[1].total - x[1].total).slice(0, 25);
  const names = top.length ? rows<Out>(await c.user.from('personnel').select('id, first_name, last_name, personnel_number').in('id', top.map(([id]) => id))) : [];
  const who = new Map(names.map((n) => [n.id as string, n]));
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return { week: `${ws} to ${end}`, people_with_hours: by.size, note: by.size > 25 ? 'Showing the 25 highest totals.' : undefined,
    people: top.map(([id, x]) => ({ name: name(who.get(id) as never), personnel_number: who.get(id)?.personnel_number, total_hours: r1(x.total), overtime_hours: r1(x.overtime), over_84: x.total > 84, by_day: Object.fromEntries(Object.entries(x.days).sort().map(([d, h]) => [d, r1(h)])), link: `/personnel/${id}` })) };
}

async function onboardingProblems(c: Ctx, a: Out): Promise<Out> {
  const r = await c.user.from('onboarding_code_failures').select('personnel_id, step, contact_type, reason, detail, notified_at, created_at, person:personnel(first_name, last_name, personnel_number, onboarding_status)').gte('created_at', since(days(a.days, 7, 90))).order('created_at', { ascending: false }).limit(60);
  return { failures: rows<Out>(r).map((f) => ({ name: name(f.person as never) || 'unknown link', onboarding_status: (f.person as Out | null)?.onboarding_status ?? null, step: f.step, contact_type: f.contact_type, reason: f.reason, detail: f.detail, staff_notified: !!f.notified_at, at: f.created_at, link: f.personnel_id ? `/personnel/${f.personnel_id}` : null })) };
}

async function watchLog(c: Ctx, a: Out): Promise<Out> {
  const from = since(days(a.days, 3, 30));
  const [issues, bell, alerts] = await Promise.all([
    c.user.from('ai_watch_issues').select('kind, summary, link, created_at').gte('created_at', from).order('created_at', { ascending: false }).limit(60),
    c.user.from('admin_notifications').select('title, message, priority, link_url, created_at').eq('notification_type', 'watchdog_incident').gte('created_at', from).order('created_at', { ascending: false }).limit(15),
    c.user.from('alert_log').select('kind, alert_date, detail, sent_at').gte('sent_at', from).order('sent_at', { ascending: false }).limit(20),
  ]);
  return { watcher_issues: rows<Out>(issues), watchdog_alerts: rows<Out>(bell), roster_alerts: rows<Out>(alerts), link: '/admin/notifications' };
}

async function auditTrail(c: Ctx, a: Out): Promise<Out> {
  if (!isUuid(a.resource_id)) return { error: 'Give the record id.' };
  const r = await c.user.from('audit_logs').select('created_at, user_email, action_type, resource_type, resource_number, success, error_message, changes_before, changes_after').eq('resource_id', a.resource_id).gte('created_at', since(days(a.days, 30, 365))).order('created_at', { ascending: false }).limit(20);
  const short = (v: unknown) => { const s = typeof v === 'string' ? v : JSON.stringify(v ?? null); return s.length > 80 ? s.slice(0, 80) + '…' : s; };
  return { entries: rows<Out>(r).map((e) => {
    const b = (e.changes_before ?? {}) as Out, af = (e.changes_after ?? {}) as Out;
    const keys = [...new Set([...Object.keys(typeof b === 'object' && b ? b : {}), ...Object.keys(typeof af === 'object' && af ? af : {})])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(af[k])).slice(0, 12);
    return { at: e.created_at, by: e.user_email, action: e.action_type, record_type: e.resource_type, record_number: e.resource_number, success: e.success, error: e.error_message, changed: Object.fromEntries(keys.map((k) => [k, { before: short(b[k]), after: short(af[k]) }])) };
  }), link: '/admin/audit-logs' };
}

async function postings(c: Ctx, a: Out): Promise<Out> {
  let q = c.user.from('job_postings').select('id, is_open, created_at, task_order:project_task_orders(title, status, headcount_needed, start_at, location_id, project:projects(id, name))').order('created_at', { ascending: false }).limit(40);
  if (a.open_only === true) q = q.eq('is_open', true);
  const list = rows<Out>(await q);
  const apps = list.length ? rows<Out>(await c.user.from('applications').select('job_posting_id, status').in('job_posting_id', list.map((p) => p.id)).limit(10000)) : [];
  const by = new Map<string, Record<string, number>>();
  for (const x of apps) { const m = by.get(x.job_posting_id as string) ?? {}; m[x.status as string] = (m[x.status as string] ?? 0) + 1; by.set(x.job_posting_id as string, m); }
  return { postings: list.map((p) => { const t = p.task_order as Out | null, pr = t?.project as Out | null; return { title: t?.title, project: pr?.name, open: p.is_open, headcount_needed: t?.headcount_needed, start_at: t?.start_at, applications: by.get(p.id as string) ?? {}, link: pr?.id ? `/projects/${pr.id}?tab=people` : '/staffing/applications' }; }), link: '/staffing/applications' };
}

export async function runStaffTool(c: Ctx, tool: string, a: Out): Promise<Out> {
  switch (tool) {
    case 'find_person': return findPerson(c, a);
    case 'person_summary': return personSummary(c, a);
    case 'find_site': return findSite(c, a);
    case 'site_roster_today': return siteRoster(c, a);
    case 'hours_summary': return hoursSummary(c, a);
    case 'onboarding_problems': return onboardingProblems(c, a);
    case 'watch_log': return watchLog(c, a);
    case 'audit_trail': return auditTrail(c, a);
    case 'postings': return postings(c, a);
    case 'navigate_to': { const path = safePath(a.path); return path ? { action: 'navigate', path } : { error: 'Not an in-app page.' }; }
    default: return { error: `Unknown lookup ${tool}` };
  }
}
