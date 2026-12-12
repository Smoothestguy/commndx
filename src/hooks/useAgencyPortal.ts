import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { AccountStatus, AgencyRole } from '@/lib/agencyAccounts';
import type { ReviewedWeek, TrackerInvoice, TrackerWeek } from '@/lib/agencyInvoices';
import type { AgencyPosition, AgencyTerms, CompanyDoc, InvoiceStatus, ProposalStatus, Requirement, RosterState, Shift, WeekStatement, WorkerReq } from '@/lib/agencyTaskOrder';

// ---- FF office side (admins and managers) ---------------------------------------------------------------------
export type AgencyUserRow = { id: string; full_name: string; email: string; role: AgencyRole; status: AccountStatus; invited_at: string; last_sign_in_at: string | null;
  phone: string | null; invite_sent_at: string | null; invite_expires_at: string | null; invite_email_ok: boolean | null; invite_text_ok: boolean | null };
export function useAgencyUsers(vendorId?: string) {
  return useQuery({ queryKey: ['agency-users', vendorId], enabled: !!vendorId, queryFn: async () => {
    const { data, error } = await supabase.from('agency_portal_users').select('id, full_name, email, role, status, invited_at, last_sign_in_at, phone, invite_sent_at, invite_expires_at, invite_email_ok, invite_text_ok').eq('vendor_id', vendorId!).order('invited_at');
    if (error) throw error; return (data ?? []) as AgencyUserRow[];
  } });
}
async function access<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('agency-portal-access', { body });
  if (error) {
    // The function answers refusals with a sentence the screen can show.
    const ctx = (error as { context?: Response }).context;
    const said = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(said?.error || 'Something went wrong. Try again.');
  }
  return data as T;
}
export function useInviteAgencyUser(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { email: string; full_name: string; role: string; phone?: string }) => access<{ ok: true }>({ action: 'invite', vendor_id: vendorId, ...v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-users', vendorId] }) });
}
/** Agency admin invitation: what the email and the text will say. Nothing is sent by the preview. */
export type InvitePreview = { email: { subject: string; text: string }; text: string; expires_days: number; test: boolean };
export const previewAgencyInvite = (v: { vendor_id: string; full_name: string; language: 'en' | 'es' }) => access<InvitePreview>({ action: 'invite_preview', ...v });
export function useSendAgencyInvite(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id?: string; email?: string; full_name?: string; phone?: string; language: 'en' | 'es' }) =>
    access<{ ok: true; email_ok: boolean | null; text_ok: boolean | null; test: boolean }>({ action: 'invite_send', vendor_id: vendorId, ...v }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['agency-users', vendorId] }) });
}
export function useRevokeAgencyUser(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => access<{ ok: true }>({ action: 'revoke', id }), onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-users', vendorId] }) });
}
export function useSetStaffingAgency(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (on: boolean) => { const { error } = await supabase.from('vendors').update({ is_staffing_agency: on }).eq('id', vendorId); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['vendors'] }); qc.invalidateQueries({ queryKey: ['vendor'] }); } });
}

export type StaffTaskOrder = {
  id: string; number: string; title: string; status: string; vendor_id: string; vendor_name: string; location_id: string; location_name: string; project_name: string | null;
  start_date: string | null; end_date: string | null; current_version: number; issued_at: string | null; accepted_version: number | null; accepted_at: string | null;
  changed_since_issue: boolean; positions: number; headcount: number; accepted_by: { name: string; title: string; at: string; version: number } | null; company_documents: CompanyDoc[];
};
export function useAgencyTaskOrdersStaff(by: { vendorId?: string; locationId?: string }, enabled = true) {
  return useQuery({ queryKey: ['agency-task-orders', by.vendorId ?? null, by.locationId ?? null], enabled: enabled && !!(by.vendorId || by.locationId), queryFn: async () => {
    const { data, error } = await supabase.rpc('agency_task_orders_staff', { p_vendor: by.vendorId ?? null, p_location: by.locationId ?? null } as never);
    if (error) throw error; return ((data as unknown) ?? []) as StaffTaskOrder[];
  } });
}
export type TaskOrderDraft = {
  id?: string; vendor_id: string; location_id: string; title: string; start_date: string; end_date: string; shifts: Shift[];
  per_diem_rate: string; lodging: string; lodging_rate: string; lodging_note: string; mob_demob: string; mob_demob_amount: string; mob_demob_note: string;
  payment_terms: string; net_days: string; timesheet_cadence: string; terms_text: string; ot_basis: string; ot_after_hours: string;
  /** Fairfield issues gear on this task order: the agency worker form then asks for shirt and boot size. */ frg_issues_gear: boolean;
  positions: AgencyPosition[]; company: Requirement[]; worker: Requirement[];
};
export type TaskOrderVersion = { id: string; version: number; sha256: string; issued_at: string; snapshot: AgencyTerms; acceptance: { signer_name: string; signer_title: string; accepted_at: string; signature_png: string } | null };
export function useAgencyTaskOrder(id?: string) {
  return useQuery({ queryKey: ['agency-task-order', id], enabled: !!id, queryFn: async () => {
    const [order, positions, reqs, versions, accepts] = await Promise.all([
      supabase.from('agency_task_orders').select('*').eq('id', id!).single(),
      supabase.from('agency_task_order_positions').select('label, headcount, agency_rate, ot_multiplier, rate_bracket_id, sort').eq('task_order_id', id!).order('sort'),
      supabase.from('agency_requirements').select('scope, key, label, sort').eq('task_order_id', id!).order('sort'),
      supabase.from('agency_task_order_versions').select('id, version, sha256, issued_at, snapshot').eq('task_order_id', id!).order('version', { ascending: false }),
      supabase.from('agency_terms_acceptances').select('version_id, signer_name, signer_title, accepted_at, signature_png').eq('task_order_id', id!),
    ]);
    const failed = order.error ?? positions.error ?? reqs.error ?? versions.error ?? accepts.error;
    if (failed) throw failed;
    return {
      order: order.data, positions: (positions.data ?? []).map((p) => ({ ...p, agency_rate: Number(p.agency_rate), ot_multiplier: Number(p.ot_multiplier) })) as AgencyPosition[],
      company: (reqs.data ?? []).filter((r) => r.scope === 'company').map(({ key, label }) => ({ key, label })) as Requirement[],
      worker: (reqs.data ?? []).filter((r) => r.scope === 'worker').map(({ key, label }) => ({ key, label })) as Requirement[],
      versions: (versions.data ?? []).map((v) => ({ ...v, snapshot: v.snapshot as unknown as AgencyTerms, acceptance: (accepts.data ?? []).find((a) => a.version_id === v.id) ?? null })) as TaskOrderVersion[],
    };
  } });
}
const refreshOrders = (qc: ReturnType<typeof useQueryClient>) => { qc.invalidateQueries({ queryKey: ['agency-task-orders'] }); qc.invalidateQueries({ queryKey: ['agency-task-order'] }); };
export function useSaveAgencyTaskOrder() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (d: TaskOrderDraft) => {
    const { positions, company, worker, id, ...order } = d;
    const { data, error } = await supabase.rpc('agency_task_order_save', { p_id: id ?? null, p_order: order, p_positions: positions,
      p_requirements: [...company.map((r) => ({ ...r, scope: 'company' })), ...worker.map((r) => ({ ...r, scope: 'worker' }))] } as never);
    if (error) throw error; return data as unknown as string;
  }, onSuccess: () => refreshOrders(qc) });
}
export function useIssueAgencyTaskOrder() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (id: string) => { const { data, error } = await supabase.rpc('agency_task_order_issue', { p_id: id }); if (error) throw error; return data as unknown as { version: number }; },
    onSuccess: () => refreshOrders(qc) });
}
export function useSetAgencyTaskOrderStatus() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (v: { id: string; status: 'closed' | 'cancelled' | 'draft' }) => { const { error } = await supabase.from('agency_task_orders').update({ status: v.status }).eq('id', v.id); if (error) throw error; },
    onSuccess: () => refreshOrders(qc) });
}

// ---- Agency side: only the agency-scoped lookups, never a table ------------------------------------------------
export type AgencyMe = { agency_name: string; logo_url: string | null; role: AgencyRole; full_name: string; email: string };
export function useAgencyMe(userId?: string | null) {
  return useQuery({ queryKey: ['agency-me', userId], enabled: !!userId, staleTime: 60_000, queryFn: async () => {
    const { data, error } = await supabase.rpc('agency_portal_me'); if (error) throw error; return (data as unknown as AgencyMe | null) ?? null;
  } });
}
export type PortalTaskOrder = { id: string; status: string; version: number; issued_at: string; sha256: string; terms: AgencyTerms; needs_acceptance: boolean;
  accepted: { version: number; name: string; title: string; at: string } | null; company_documents: CompanyDoc[] };
export function useAgencyPortalTaskOrders(enabled = true) {
  return useQuery({ queryKey: ['agency-portal-task-orders'], enabled, queryFn: async () => {
    const { data, error } = await supabase.rpc('agency_portal_task_orders'); if (error) throw error; return ((data as unknown) ?? []) as PortalTaskOrder[];
  } });
}
export type PortalUser = { full_name: string; email: string; role: string; status: string; last_sign_in_at: string | null };
export function useAgencyPortalUsers(enabled: boolean) {
  return useQuery({ queryKey: ['agency-portal-users'], enabled, queryFn: async () => {
    const { data, error } = await supabase.rpc('agency_portal_users_list'); if (error) throw error; return ((data as unknown) ?? []) as PortalUser[];
  } });
}
export function useAcceptAgencyTerms() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (v: { id: string; version: number; sha256: string; name: string; title: string; signature: string }) => {
    const { error } = await supabase.rpc('agency_accept_terms', { p_task_order: v.id, p_version: v.version, p_sha256: v.sha256, p_name: v.name, p_title: v.title, p_signature: v.signature });
    if (error) throw error;
  }, onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-portal-task-orders'] }) });
}
export type CodeStart = { sent: boolean; verification_id?: string; reason?: string; minutes?: number };
export type CodeCheck = { verified: boolean; reason?: string; minutes?: number; left?: number; access_token?: string; refresh_token?: string; step?: 'phone'; verification_id?: string; phone_last4?: string };
export const startAgencySignIn = (email: string) => access<CodeStart>({ action: 'start', email });
export const checkAgencyCode = (verification_id: string, code: string) => access<CodeCheck>({ action: 'verify', verification_id, code });
export const checkAgencyPhoneCode = (email: string, verification_id: string, code: string) => access<CodeCheck>({ action: 'verify_phone', email, verification_id, code });
export const resendAgencyPhoneCode = (email: string) => access<CodeCheck>({ action: 'resend_phone', email });

// ---- Agency team ---------------------------------------------------------------------------------------------
export type TeamExtras = { emergency: { name: string; relationship: string | null; phone: string } | null; languages: string[]; certifications: { id: string; name: string; expiry_date: string | null }[]; id_on_file: boolean };
export type TeamPerson = { /** The agency worker form is finished (everything on it except the photo). */ form_complete?: boolean; /** Photo on file without the face-photo consent. */ needs_face_consent?: boolean; onboarding?: { completed_at: string | null } | null; sites?: { name: string; state: 'active' | 'pending' }[]; id: string; first_name: string; last_name: string; can_link: boolean; phone: string | null; email: string | null; extras: TeamExtras | null; added_at: string; missing: { gap: string; level: 'required' | 'recommended' | 'optional' }[];
  link: { created_at: string; opened_at: string | null; completed_at: string | null; expires_at: string } | null };
export function useAgencyTeam() {
  return useQuery({ queryKey: ['agency-team'], queryFn: async () => {
    const { data, error } = await supabase.rpc('agency_team_list'); if (error) throw error; return data as unknown as { people: TeamPerson[]; in_review: number };
  } });
}
export function useAddAgencyWorker() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (v: { first: string; last: string; phone: string }) => {
    const { data, error } = await supabase.rpc('agency_team_add', { p_first: v.first, p_last: v.last, p_phone: v.phone }); if (error) throw error;
    return data as unknown as { status: 'added' | 'already_on_team' | 'review' };
  }, onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-team'] }) });
}
export function useAgencyProfileLink() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (id: string) => {
    const { data, error } = await supabase.rpc('agency_team_link', { p_personnel: id }); if (error) throw error; return data as unknown as { path: string; expires_days: number };
  }, onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-team'] }) });
}
export function useAgencyWorkerContact() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (v: { id: string; phone: string; email: string }) => {
    const { error } = await supabase.rpc('agency_team_contact', { p_personnel: v.id, p_phone: v.phone, p_email: v.email }); if (error) throw error;
  }, onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-team'] }) });
}
// FF side: additions that matched someone already on file.
export type TeamRequest = { id: string; first_name: string; last_name: string; phone: string; reason: string | null; matched_personnel_id: string | null; created_at: string };
export function useAgencyTeamRequests(vendorId?: string) {
  return useQuery({ queryKey: ['agency-team-requests', vendorId], enabled: !!vendorId, queryFn: async () => {
    const { data, error } = await supabase.from('agency_team_requests').select('id, first_name, last_name, phone, reason, matched_personnel_id, created_at').eq('vendor_id', vendorId!).eq('status', 'review').order('created_at');
    if (error) throw error; return (data ?? []) as TeamRequest[];
  } });
}
export function useHandleAgencyTeamRequest(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (id: string) => { const { error } = await supabase.from('agency_team_requests').update({ status: 'handled', handled_at: new Date().toISOString() }).eq('id', id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-team-requests', vendorId] }) });
}

// ---- Proposals ------------------------------------------------------------------------------------------------
export type PortalProposal = { id: string; personnel_id: string; name: string; position: string; status: ProposalStatus; shared_note: string | null; proposed_at: string; decided_at: string | null;
  roster: RosterState; unassign_requested: boolean; requirements: WorkerReq[] };
export type PortalProposals = { blocked: 'closed' | 'documents' | null; positions: { label: string; headcount: number; filled: number }[]; worker_requirements: Requirement[];
  proposals: PortalProposal[]; team: { id: string; name: string }[] };
const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never); if (error) throw error; return data as unknown as T;
};
export function useAgencyProposalsPortal(taskOrderId?: string) {
  return useQuery({ queryKey: ['agency-proposals-portal', taskOrderId], enabled: !!taskOrderId, queryFn: () => rpc<PortalProposals>('agency_proposals_portal', { p_task_order: taskOrderId }) });
}
export function useAgencyProposalAction(taskOrderId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { kind: 'propose'; position: string; personnel: string; attested: string[] } | { kind: 'withdraw'; id: string } | { kind: 'unassign'; id: string; note: string }): Promise<unknown> =>
    v.kind === 'propose' ? rpc('agency_propose', { p_task_order: taskOrderId, p_position: v.position, p_personnel: v.personnel, p_attested: v.attested })
      : v.kind === 'withdraw' ? rpc('agency_proposal_withdraw', { p_id: v.id }) : rpc('agency_unassign_request', { p_id: v.id, p_note: v.note }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-proposals-portal', taskOrderId] }) });
}
export type StaffProposal = { id: string; task_order_id: string; task_order_number: string; vendor_id: string; vendor_name: string; location_id: string; location_name: string; personnel_id: string; name: string;
  position: string; status: ProposalStatus; proposed_at: string; decided_at: string | null; decision_reason: string | null; shared_note: string | null; roster: RosterState;
  unassign_requested_at: string | null; unassign_note: string | null; profile_missing: string[]; form_complete?: boolean; requirements: WorkerReq[] };
export function useAgencyProposalsStaff(by: { vendorId?: string; locationId?: string }, enabled = true) {
  return useQuery({ queryKey: ['agency-proposals-staff', by.vendorId ?? null, by.locationId ?? null], enabled: enabled && !!(by.vendorId || by.locationId),
    queryFn: () => rpc<StaffProposal[]>('agency_proposals_staff', { p_vendor: by.vendorId ?? null, p_location: by.locationId ?? null }) });
}
export function useAgencyProposalDecision() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { kind: 'decide'; id: string; approve: boolean; reason: string; shared: string; checks: string[] } | { kind: 'checks'; id: string; checks: string[] } | { kind: 'unassign'; id: string; confirm: boolean }): Promise<unknown> =>
    v.kind === 'decide' ? rpc('agency_proposal_decide', { p_id: v.id, p_approve: v.approve, p_reason: v.reason, p_shared_note: v.shared, p_ff_checks: v.checks })
      : v.kind === 'checks' ? rpc('agency_proposal_checks', { p_id: v.id, p_ff_checks: v.checks })
      : rpc('agency_unassign_decide', { p_id: v.id, p_confirm: v.confirm }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agency-proposals-staff'] }); qc.invalidateQueries({ queryKey: ['location-staffing-summary'] }); } });
}

// ---- Hours, weekly statements and invoices ---------------------------------------------------------------------
export type PortalInvoice = { id: string; number?: string | null; due_date?: string | null; week_start?: string; status: InvoiceStatus; total: number; agency_number: string | null; submitted_at: string; decided_at: string | null; shared_note: string | null; paid: boolean | null };
export type PortalWeek = ReviewedWeek & { week_over: boolean; can_invoice: boolean; invoice: PortalInvoice | null;
  people: { personnel_id: string; name: string; position: string; roster: RosterState; checkin: string | null; arrived_today: boolean; hours_today: number }[] };
export function useAgencyHoursPortal(taskOrderId: string, weekStart: string) {
  return useQuery({ queryKey: ['agency-hours-portal', taskOrderId, weekStart], queryFn: () => rpc<PortalWeek>('agency_hours_portal', { p_task_order: taskOrderId, p_week_start: weekStart }) });
}
export function useAgencyInvoicesPortal(taskOrderId: string) {
  return useQuery({ queryKey: ['agency-invoices-portal', taskOrderId], queryFn: () => rpc<PortalInvoice[]>('agency_invoices_portal', { p_task_order: taskOrderId }) });
}
export function useSubmitAgencyInvoice(taskOrderId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { weekStart: string; number: string; total: number }) => rpc('agency_invoice_submit', { p_task_order: taskOrderId, p_week_start: v.weekStart, p_number: v.number, p_total: v.total }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agency-hours-portal', taskOrderId] }); qc.invalidateQueries({ queryKey: ['agency-invoices-portal', taskOrderId] }); qc.invalidateQueries({ queryKey: ['agency-tracker-portal'] }); } });
}
export type StaffInvoice = { id: string; task_order_id: string; task_order_number: string; location_name: string; week_start: string; agency_number: string | null; status: InvoiceStatus; total: number;
  statement: WeekStatement; submitted_at: string; decided_at: string | null; shared_note: string | null; vendor_bill_id: string | null; vendor_bill_number: string | null; current_total: number | null };
export function useAgencyInvoicesStaff(vendorId?: string) {
  return useQuery({ queryKey: ['agency-invoices-staff', vendorId], enabled: !!vendorId, queryFn: () => rpc<StaffInvoice[]>('agency_invoices_staff', { p_vendor: vendorId }) });
}
export type StaffWeek = ReviewedWeek & { invoice: { id: string; number: string | null; status: InvoiceStatus } | null };
export function useAgencyWeekStaff(taskOrderId: string | undefined, weekStart: string) {
  return useQuery({ queryKey: ['agency-week-staff', taskOrderId, weekStart], enabled: !!taskOrderId, queryFn: () => rpc<StaffWeek>('agency_week_staff', { p_task_order: taskOrderId, p_week_start: weekStart }) });
}
export function useDecideAgencyInvoice(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: string; approve: boolean; note: string }) => rpc<{ status: string; vendor_bill_number?: string }>('agency_invoice_decide', { p_id: v.id, p_approve: v.approve, p_note: v.note }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agency-invoices-staff', vendorId] }); qc.invalidateQueries({ queryKey: ['agency-tracker-staff', vendorId] }); qc.invalidateQueries({ queryKey: ['agency-week-staff'] }); qc.invalidateQueries({ queryKey: ['vendor-bills'] }); } });
}

// ---- Weekly time review (FF publishes, the agency approves or disputes) and the invoice tracker ------------------
export function useAgencyWeekReview(taskOrderId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { weekStart: string; personnel: string | null; action: 'approve' | 'dispute' | 'undo'; note?: string }) =>
    rpc<{ changed: number }>('agency_week_review', { p_task_order: taskOrderId, p_week_start: v.weekStart, p_personnel: v.personnel, p_action: v.action, p_note: v.note ?? null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agency-hours-portal', taskOrderId] }); qc.invalidateQueries({ queryKey: ['agency-tracker-portal'] }); } });
}
export type Tracker = { invoices: TrackerInvoice[]; weeks: TrackerWeek[]; can_invoice?: boolean };
export function useAgencyTrackerPortal() {
  return useQuery({ queryKey: ['agency-tracker-portal'], queryFn: () => rpc<Tracker>('agency_invoice_tracker_portal', {}) });
}
export function useAgencyTrackerStaff(vendorId?: string) {
  return useQuery({ queryKey: ['agency-tracker-staff', vendorId], enabled: !!vendorId, queryFn: () => rpc<Tracker>('agency_invoice_tracker_staff', { p_vendor: vendorId }) });
}
const staffKeys = (qc: ReturnType<typeof useQueryClient>, vendorId: string) => { qc.invalidateQueries({ queryKey: ['agency-tracker-staff', vendorId] }); qc.invalidateQueries({ queryKey: ['agency-week-staff'] }); };
export function usePublishAgencyWeek(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { taskOrderId: string; weekStart: string; publish: boolean }) =>
    rpc<{ published: boolean; pending_hours?: number }>('agency_week_publish', { p_task_order: v.taskOrderId, p_week_start: v.weekStart, p_publish: v.publish }), onSuccess: () => staffKeys(qc, vendorId) });
}
export function useResolveAgencyDispute(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { taskOrderId: string; weekStart: string; personnel: string; note: string }) =>
    rpc('agency_week_resolve', { p_task_order: v.taskOrderId, p_week_start: v.weekStart, p_personnel: v.personnel, p_note: v.note }), onSuccess: () => staffKeys(qc, vendorId) });
}
export function useRecordAgencyPayment(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { invoiceId: string; date: string; amount: number; reference: string; method: string }) =>
    rpc('agency_invoice_payment', { p_invoice: v.invoiceId, p_date: v.date, p_amount: v.amount, p_reference: v.reference, p_method: v.method }),
    onSuccess: () => { staffKeys(qc, vendorId); qc.invalidateQueries({ queryKey: ['vendor-bills'] }); qc.invalidateQueries({ queryKey: ['vendor-bill'] }); } });
}
/** The "Agency invoice approved" email: once per invoice, recipients chosen by the server. */
export async function sendAgencyApprovalEmail(invoiceId: string): Promise<{ sent: number; failed?: number; already?: boolean; test?: boolean }> {
  const { data, error } = await supabase.functions.invoke('agency-invoice-email', { body: { invoice_id: invoiceId } });
  if (error) { const ctx = (error as { context?: Response }).context; const said = ctx ? await ctx.json().catch(() => null) : null; throw new Error(said?.error || 'The email could not be sent'); }
  return data;
}

// ---- Sub-accounts: the agency admin asks, an FF admin approves; suspend / reactivate / cancel ----------------------
export type AccountRequest = { id: string; full_name: string; email: string; role: AgencyRole; status: 'pending' | 'approved' | 'denied' | 'cancelled'; requested_at: string; decided_at: string | null; decision_note: string | null };
export type AgencyAccounts = { accounts: AgencyUserRow[]; requests: AccountRequest[] };
export function useAgencyAccounts(enabled: boolean) {
  return useQuery({ queryKey: ['agency-accounts'], enabled, queryFn: () => access<AgencyAccounts>({ action: 'accounts' }) });
}
export function useAgencyAccountRequest() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { kind: 'ask'; full_name: string; email: string; role: AgencyRole } | { kind: 'cancel'; id: string }) =>
    v.kind === 'ask' ? access<{ ok: true }>({ action: 'request_account', full_name: v.full_name, email: v.email, role: v.role }) : access<{ ok: true }>({ action: 'request_cancel', id: v.id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['agency-accounts'] }) });
}
/** Suspend, reactivate or cancel a login. `vendorId` is given on the FF side so its lists refresh. */
export function useSetAgencyAccount(vendorId?: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: string; to: 'suspended' | 'active' | 'revoked' }) => access<{ ok: true }>({ action: 'account_set', ...v }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agency-accounts'] }); if (vendorId) qc.invalidateQueries({ queryKey: ['agency-users', vendorId] }); } });
}
export function useAgencyAccountRequestsStaff(vendorId?: string) {
  return useQuery({ queryKey: ['agency-account-requests', vendorId], enabled: !!vendorId, queryFn: async () => {
    const { data, error } = await supabase.from('agency_account_requests').select('id, full_name, email, role, status, requested_at, decided_at, decision_note').eq('vendor_id', vendorId!).eq('status', 'pending').order('requested_at');
    if (error) throw error; return (data ?? []) as AccountRequest[];
  } });
}
export function useDecideAgencyAccountRequest(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: string; approve: boolean; note?: string }) => access<{ ok: true; status: string; invited?: boolean; test?: boolean }>({ action: 'request_decide', ...v }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agency-account-requests', vendorId] }); qc.invalidateQueries({ queryKey: ['agency-users', vendorId] }); } });
}

// ---- Agency settings: name shown, contact and logo (private file, short-lived link) --------------------------------
export type AgencySettings = { vendor_name: string; display_name: string; contact_name: string; contact_phone: string; logo_url: string | null; updated_at: string | null };
async function settings(body: Record<string, unknown>): Promise<AgencySettings> {
  const { data, error } = await supabase.functions.invoke('agency-settings', { body });
  if (error) { const ctx = (error as { context?: Response }).context; const said = ctx ? await ctx.json().catch(() => null) : null; throw new Error(said?.error || 'Something went wrong. Try again.'); }
  return data as AgencySettings;
}
/** For the portal (no vendor id: the caller's own agency) or the FF side (a vendor id). The logo link lasts an hour, so it is refetched before that. */
export function useAgencySettings(vendorId?: string, enabled = true) {
  return useQuery({ queryKey: ['agency-settings', vendorId ?? 'mine'], enabled, staleTime: 30 * 60_000, refetchInterval: 45 * 60_000, queryFn: () => settings({ action: 'get', ...(vendorId ? { vendor_id: vendorId } : {}) }) });
}
export function useSaveAgencySettings() {
  const qc = useQueryClient();
  const done = (d: AgencySettings) => { qc.setQueryData(['agency-settings', 'mine'], d); qc.invalidateQueries({ queryKey: ['agency-me'] }); };
  return useMutation({ mutationFn: (v: { kind: 'info'; display_name: string; contact_name: string; contact_phone: string } | { kind: 'logo'; data: string } | { kind: 'logo_remove' }) =>
    v.kind === 'info' ? settings({ action: 'save', display_name: v.display_name, contact_name: v.contact_name, contact_phone: v.contact_phone }) : v.kind === 'logo' ? settings({ action: 'logo', data: v.data }) : settings({ action: 'logo_remove' }),
    onSuccess: done });
}
