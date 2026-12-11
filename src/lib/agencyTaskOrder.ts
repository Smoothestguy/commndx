// Agency task orders (what FF pays a staffing agency for a site) and what the agency portal may show.
// The agency rate is its own number: it never comes from, and is never shown beside, the customer rate.
export type Requirement = { key: string; label: string };
export type Shift = { name: string; start: string; end: string };
export type AgencyPosition = { label: string; headcount: number; agency_rate: number; ot_multiplier: number; rate_bracket_id?: string | null };
export type AgencyTerms = {
  number: string; title: string; agency: string;
  site: { name: string | null; address: string | null; city: string | null; state: string | null };
  start_date: string | null; end_date: string | null; shifts: Shift[];
  positions: Omit<AgencyPosition, 'rate_bracket_id'>[];
  ot_basis?: 'weekly' | 'daily' | 'none'; ot_after_hours?: number;
  per_diem_rate: number | null;
  lodging: 'not_included' | 'provided_by_ff' | 'allowance'; lodging_rate: number | null; lodging_note: string | null;
  mob_demob: 'not_paid' | 'paid'; mob_demob_amount: number | null; mob_demob_note: string | null;
  payment_terms: string | null; net_days?: number | null; timesheet_cadence: 'weekly' | 'biweekly'; terms_text: string | null;
  company_requirements: Requirement[]; worker_requirements: Requirement[];
};
export type CompanyDoc = Requirement & { on_file: boolean };

export const COMPANY_REQUIREMENTS: Requirement[] = [
  { key: 'coi', label: 'Certificate of insurance (COI)' },
  { key: 'w9', label: 'Agency W-9' },
];
export const WORKER_REQUIREMENTS: Requirement[] = [
  { key: 'gov_id', label: 'Government ID' },
  { key: 'certifications', label: 'Certifications' },
  { key: 'background_attestation', label: 'Background-check attestation by the agency' },
  { key: 'ppe', label: 'PPE' },
];
export const LODGING_LABEL = { not_included: 'Not included', provided_by_ff: 'Provided by Fairfield Response Group', allowance: 'Allowance per person per night' } as const;
export const OT_BASIS_LABEL = { weekly: 'Weekly', daily: 'Daily', none: 'No overtime' } as const;
/** How overtime is counted on this task order. Versions issued before the rule existed are weekly over 40. */
export function otLine(t: { ot_basis?: string | null; ot_after_hours?: number | string | null }): string {
  const basis = t.ot_basis ?? 'weekly', after = Number(t.ot_after_hours ?? (basis === 'daily' ? 8 : 40));
  return basis === 'none' ? 'No overtime: every hour at the regular rate' : `Over ${after} hours per ${basis === 'daily' ? 'day' : 'week'}, per person`;
}
export const CADENCE_LABEL = { weekly: 'Weekly', biweekly: 'Every two weeks' } as const;

export type TermsState = 'draft' | 'changed' | 'awaiting' | 'accepted' | 'closed';
/** Where a task order stands. "changed" = edited after it was issued, so the agency still sees the older version. */
export function termsState(o: { status: string; current_version: number; accepted_version: number | null; changed_since_issue?: boolean }): TermsState {
  if (o.status === 'closed' || o.status === 'cancelled') return 'closed';
  if (o.current_version === 0) return 'draft';
  if (o.changed_since_issue) return 'changed';
  return o.accepted_version === o.current_version ? 'accepted' : 'awaiting';
}
export const TERMS_LABEL: Record<TermsState, string> = {
  draft: 'Draft, not sent', changed: 'Edited, issue a new version', awaiting: 'Unsigned', accepted: 'Signed', closed: 'Closed',
};
/**
 * The task order itself is the agreement (owner: there is no master agreement) and signing does not block anything for now:
 * workers can be proposed on any issued, open task order once every required company document is on file.
 */
export const readyForProposals = (state: TermsState, docs: CompanyDoc[]) => state !== 'draft' && state !== 'closed' && docs.every((d) => d.on_file);

export const money = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? '' : `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
/** "07:00" -> "7:00 AM". Anything else is returned as typed. */
export function clock12(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return hhmm ?? '';
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
export const shiftLine = (s: Shift) => `${s.name}: ${clock12(s.start)} to ${clock12(s.end)}`;

/** Why the positions cannot be saved, or null. */
export function positionProblem(rows: AgencyPosition[]): string | null {
  if (!rows.length) return 'Add at least one position.';
  const seen = new Set<string>();
  for (const r of rows) {
    const label = r.label.trim();
    if (label.length < 2) return 'Every position needs a name.';
    if (seen.has(label.toLowerCase())) return `"${label}" is listed twice.`;
    seen.add(label.toLowerCase());
    if (!Number.isInteger(r.headcount) || r.headcount < 1) return `${label}: headcount must be 1 or more.`;
    if (!Number.isFinite(r.agency_rate) || r.agency_rate < 0) return `${label}: enter the rate paid to the agency.`;
    if (!Number.isFinite(r.ot_multiplier) || r.ot_multiplier < 1 || r.ot_multiplier > 3) return `${label}: the OT multiplier must be between 1 and 3.`;
  }
  return null;
}
/** A stable key for a requirement FF typed in. */
export const requirementKey = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'item';

// Nothing the agency portal receives may carry one of these, at any depth.
export const AGENCY_FORBIDDEN_KEYS = ['bill_rate', 'pay_rate', 'default_pay_rate', 'hourly_rate', 'rate_bracket_id', 'margin', 'customer_ref', 'ssn', 'itin', 'tax_id', 'bank_account_number', 'bank_routing_number', 'date_of_birth'];
export function forbiddenKeysIn(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => forbiddenKeysIn(v, found));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { if (AGENCY_FORBIDDEN_KEYS.includes(k.toLowerCase())) found.push(k); forbiddenKeysIn(v, found); }
  return found;
}

// ---- Proposals: an agency puts its own workers on a task order position, FF approves each one -------------------
export type ProposalStatus = 'proposed' | 'approved' | 'not_approved' | 'withdrawn' | 'unassigned';
export type RosterState = 'active' | 'pending' | 'off' | null;
export type WorkerReq = Requirement & { how: 'ff' | 'profile' | 'agency' | null };
export const REQ_HOW = { ff: 'checked by FF', profile: 'on the worker profile', agency: 'confirmed by the agency' } as const;
/** What a proposal is called. The agency never sees more than "Not approved" for a decline. */
export function proposalLabel(status: ProposalStatus, roster: RosterState, unassignRequested = false): string {
  if (status === 'proposed') return 'Proposed';
  if (status === 'not_approved') return 'Not approved';
  if (status === 'withdrawn') return 'Withdrawn';
  if (status === 'unassigned') return 'Unassigned';
  const base = roster === 'active' ? 'Approved, active on the roster' : roster === 'pending' ? 'Approved, pending requirements' : 'Approved, not on the roster now';
  return unassignRequested ? `${base} · unassign requested` : base;
}
export const missingReqs = (reqs: WorkerReq[]) => reqs.filter((r) => !r.how);
/** Proposed / approved / active per task order, for the site page and the vendor's Agency tab. */
export function proposalCounts(rows: { task_order_id: string; status: ProposalStatus; roster: RosterState }[]): Record<string, { proposed: number; approved: number; active: number }> {
  const out: Record<string, { proposed: number; approved: number; active: number }> = {};
  for (const r of rows) {
    const c = (out[r.task_order_id] ??= { proposed: 0, approved: 0, active: 0 });
    if (r.status === 'proposed') c.proposed += 1;
    if (r.status === 'approved') { c.approved += 1; if (r.roster === 'active') c.active += 1; }
  }
  return out;
}

// ---- Hours, weekly statements and invoices ------------------------------------------------------------------------
export type WeekLine = { personnel_id: string; name: string; position: string; rate: number; ot_multiplier: number; days: Record<string, number>;
  hours: number; pending_hours: number; regular_hours: number; ot_hours: number; days_worked: number; labor: number; per_diem: number; lodging: number; total: number };
export type WeekStatement = { number: string; title: string; week_start: string; week_end: string; ot_basis: string; ot_after_hours: number; lines: WeekLine[]; hours: number; pending_hours: number; total: number };
export type InvoiceStatus = 'submitted' | 'approved' | 'declined';
/** Monday of the week a date falls in, as YYYY-MM-DD. Agency weeks run Monday to Sunday, like FF's weekly labor invoices. */
export function mondayOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
export const weekDays = (weekStart: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
/** Why the agency cannot invoice this week yet, or null. One invoice per week per task order. */
export function invoiceBlock(w: { week_over: boolean; pending_hours: number; total: number; can_invoice: boolean; invoice: { status: InvoiceStatus } | null }): string | null {
  if (w.invoice && w.invoice.status !== 'declined') return w.invoice.status === 'approved' ? 'This week was invoiced and approved.' : 'This week was invoiced. Fairfield Response Group is reviewing it.';
  if (!w.week_over) return 'The week is not over yet.';
  if (w.pending_hours > 0) return `Fairfield Response Group is still approving ${w.pending_hours} hours for this week.`;
  if (w.total <= 0) return 'There are no approved hours to invoice for this week.';
  if (!w.can_invoice) return 'Only your agency admin can submit the invoice.';
  return null;
}
export const INVOICE_LABEL: Record<InvoiceStatus, string> = { submitted: 'Submitted, waiting for approval', approved: 'Approved', declined: 'Declined' };
export const CHECKIN_LABEL: Record<string, string> = { booked: 'Not checked in yet', checked_in: 'Checked in', cant_make_it: "Can't make it", unassigned_no_checkin: 'Unassigned, no check-in', kept: 'Kept by staff', not_required: 'Check-in not required', cancelled: 'Check-in cancelled' };
