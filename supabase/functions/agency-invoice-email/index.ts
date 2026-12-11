// FF admin only: the "Agency invoice approved" email, sent once per approved agency invoice to the agency's
// admins (link into the agency portal) and to FF accounting (link to the vendor's Agency tab). No recipient is
// accepted from the request: the function reads them itself. "ZZ TEST" agencies are never emailed; the
// rendered subject and text come back instead so the wording can be checked.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { ADMIN_ROLES, requireCaller } from '../_shared/requireCaller.ts';
import { renderEmail, weekRangeUS, type Vars } from '../_shared/emailTemplates.ts';
import { loadTemplate, publicSiteUrl, sendTemplateEmail, textNumber } from '../_shared/emailSend.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const Body = z.object({ invoice_id: z.string().uuid() }).strict();
const KEY = 'agency_invoice_approved' as const;
const money = (n: number) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fullName = (p: { first_name?: string | null; last_name?: string | null } | null) => [p?.first_name, p?.last_name].filter(Boolean).join(' ').trim();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const caller = await requireCaller(req, ADMIN_ROLES);
  if (caller instanceof Response) return caller;
  if (!caller.uid) return json({ error: 'Sign in required' }, 401);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: inv } = await db.from('agency_invoices').select('id, number, status, total, week_start, vendor_id, task_order_id, decided_by').eq('id', parsed.data.invoice_id).maybeSingle();
    if (!inv || inv.status !== 'approved') return json({ error: 'This email is only sent for an approved invoice' }, 400);
    const [{ data: vendor }, { data: order }, { data: approver }] = await Promise.all([
      db.from('vendors').select('name').eq('id', inv.vendor_id).maybeSingle(),
      db.from('agency_task_orders').select('number, location_id').eq('id', inv.task_order_id).maybeSingle(),
      inv.decided_by ? db.from('profiles').select('first_name, last_name, email').eq('id', inv.decided_by).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const { data: site } = order?.location_id ? await db.from('project_locations').select('name, project_id').eq('id', order.location_id).maybeSingle() : { data: null };
    const { data: project } = site?.project_id ? await db.from('projects').select('name').eq('id', site.project_id).maybeSingle() : { data: null };
    const base = publicSiteUrl();
    const vars: Vars = {
      agency: vendor?.name ?? '', project: project?.name ?? '', site: site?.name ?? '', week_range: weekRangeUS(inv.week_start), invoice_number: inv.number ?? '',
      amount: money(inv.total), approved_by: fullName(approver) || 'Fairfield Response Group', text_number: textNumber(),
    };
    const portalLink = `${base}/vendor/agency/invoices?invoice=${inv.id}`, staffLink = `${base}/vendors/${inv.vendor_id}?tab=agency&invoice=${inv.id}`;

    // Made-up agencies: nothing is sent, the wording comes back.
    if ((vendor?.name ?? '').startsWith('ZZ TEST')) {
      const r = renderEmail(KEY, 'en', await loadTemplate(db, KEY), { ...vars, link: portalLink });
      return json({ sent: 0, test: true, subject: r.subject, text: r.text });
    }

    // One email per invoice: reserve it before sending.
    const { data: reserved } = await db.from('agency_invoices').update({ approval_email_at: new Date().toISOString() }).eq('id', inv.id).is('approval_email_at', null).select('id');
    if (!reserved?.length) return json({ sent: 0, already: true });

    const { data: admins } = await db.from('agency_portal_users').select('email').eq('vendor_id', inv.vendor_id).eq('role', 'agency_admin').neq('status', 'revoked');
    const { data: roles } = await db.from('user_roles').select('user_id').eq('role', 'accounting');
    const ids = (roles ?? []).map((r: { user_id: string }) => r.user_id);
    const { data: acct } = ids.length ? await db.from('profiles').select('email').in('id', ids) : { data: [] };
    // Nobody has the accounting role: the approving admin gets FF's copy.
    const staff = (acct ?? []).map((p: { email: string | null }) => p.email).filter(Boolean) as string[];
    if (!staff.length && approver?.email) staff.push(approver.email);
    const clean = (list: string[]) => [...new Set(list.map((e) => e.trim().toLowerCase()).filter((e) => /^\S+@\S+\.\S+$/.test(e)))];
    const agencyTo = clean((admins ?? []).map((a: { email: string }) => a.email)), staffTo = clean(staff).filter((e) => !agencyTo.includes(e));

    let sent = 0, failed = 0;
    const stored = await loadTemplate(db, KEY);
    for (const [list, link] of [[agencyTo, portalLink], [staffTo, staffLink]] as const) for (const to of list) {
      const r = await sendTemplateEmail(db, KEY, 'en', to, { ...vars, link }, {}, { stored, idempotencyKey: `agency-invoice-approved-${inv.id}-${to}` });
      if (r.ok) sent += 1; else { failed += 1; console.error('[agency-invoice-email] send failed:', r.error); }
    }
    // Nothing went out: release the reservation so "Send approval email" can try again.
    if (!sent) await db.from('agency_invoices').update({ approval_email_at: null }).eq('id', inv.id);
    await db.from('audit_logs').insert({ user_id: caller.uid, user_email: '', action_type: 'agency_invoice_approval_email', resource_type: 'agency_invoice', resource_id: inv.id, resource_number: inv.number,
      success: sent > 0, metadata: { vendor_id: inv.vendor_id, agency_recipients: agencyTo.length, staff_recipients: staffTo.length, sent, failed } });
    if (!sent) return json({ error: agencyTo.length + staffTo.length ? 'The email could not be sent' : 'Nobody to email: the agency has no admin and nobody has the accounting role' }, 502);
    return json({ sent, failed, agency: agencyTo.length, staff: staffTo.length });
  } catch (e) {
    console.error('[agency-invoice-email]', (e as Error).message);
    return json({ error: 'Something went wrong' }, 500);
  }
});
