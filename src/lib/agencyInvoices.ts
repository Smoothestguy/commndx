// Agency weekly hours, statements and the invoice tracker: the pure rules shared by the agency portal and the FF side.
// Owner rule (Dec 12 2026): FRG adds and approves ALL hours. The agency only reads its weekly hours and statement and may
// send a question; FRG creates the statement from FRG-approved hours -> FRG admin approval -> payments.
import type { InvoiceStatus, WeekLine, WeekStatement } from './agencyTaskOrder';

export type ReviewCounts = { to_review: number; approved: number; disputed: number; resolved: number };
export type ReviewedLine = WeekLine;
export type ReviewedWeek = Omit<WeekStatement, 'lines'> & { lines: WeekLine[]; published: boolean; published_at: string | null; ready: boolean };
/** What an agency portal login may do with hours and statements: read and ask. Nothing else, for every role. */
export const AGENCY_HOURS_ACTIONS = ['view', 'download', 'question'] as const;
export const QUESTION_MIN = 5, QUESTION_MAX = 500;
export const questionProblem = (text: string): string | null => {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length < QUESTION_MIN ? 'Write your question first.' : t.length > QUESTION_MAX ? `Keep it under ${QUESTION_MAX} characters.` : null;
};
type GenWeek = { week_over: boolean; pending_hours: number; total: number; invoice: { status: InvoiceStatus } | null };
/** Why FRG cannot create this week's statement yet, or null. One statement per week per task order, from approved hours only. */
export function statementBlock(w: GenWeek): string | null {
  if (w.invoice && w.invoice.status !== 'declined') return w.invoice.status === 'approved' ? 'This week has an approved statement.' : 'This week has a statement waiting for admin approval.';
  if (!w.week_over) return 'The week is not over yet.';
  if (Number(w.pending_hours) > 0) return `Approve or void the ${w.pending_hours} hours still waiting for this week first.`;
  if (Number(w.total) <= 0) return 'There are no approved hours for this week.';
  return null;
}
/** What the agency reads above a week. It never offers an action on the time itself. */
export function agencyWeekNote(w: { published: boolean; pending_hours: number; hours: number; invoice: { status: InvoiceStatus } | null }): string {
  if (w.invoice && w.invoice.status !== 'declined') return w.invoice.status === 'approved' ? 'Fairfield Response Group approved the statement for this week.' : 'Fairfield Response Group created the statement for this week and is approving it.';
  if (w.published) return 'Fairfield Response Group finished this week. The statement comes next.';
  if (Number(w.hours) <= 0 && Number(w.pending_hours) <= 0) return 'No hours recorded for this week yet.';
  return 'Hours so far, as recorded and approved by Fairfield Response Group. Amounts appear when the week is finished.';
}

export type TrackerPayment = { date: string; amount: number; method: string | null; reference: string | null };
export type TrackerInvoice = {
  id: string; number: string | null; agency_number: string | null; task_order_id: string; task_order_number: string; project_id: string | null; project_name: string | null; location_name: string;
  week_start: string; week_end: string; status: InvoiceStatus; total: number; submitted_at: string; decided_at: string | null; shared_note: string | null; approved_by: string | null;
  invoice_date: string; net_days: number; due_date: string; overdue: boolean;
  paid_amount: number; balance: number; payments: TrackerPayment[]; statement: WeekStatement;
  // FF side only
  vendor_bill_id?: string | null; vendor_bill_number?: string | null; approval_email_at?: string | null; current_total?: number | null;
};
export type TrackerWeek = {
  task_order_id: string; task_order_number: string; title: string; location_name: string; project_id: string | null; project_name: string | null; week_start: string; week_end: string; published_at: string;
  hours: number; total: number; pending_hours: number; review: ReviewCounts; ready: boolean; invoice: { id: string; number: string | null; status: InvoiceStatus } | null;
};
export type PayStatus = 'unpaid' | 'partial' | 'paid';
export const PAY_LABEL: Record<PayStatus, string> = { unpaid: 'Unpaid', partial: 'Partly paid', paid: 'Paid' };
/** Payment status of an approved invoice; null while it is not approved. */
export const payStatus = (i: Pick<TrackerInvoice, 'status' | 'paid_amount' | 'balance'>): PayStatus | null =>
  i.status !== 'approved' ? null : Number(i.balance) <= 0 ? 'paid' : Number(i.paid_amount) > 0 ? 'partial' : 'unpaid';

const liveInvoice = (w: TrackerWeek) => !!w.invoice && w.invoice.status !== 'declined';
/** Where a published week stands. Only FRG ever has something to do. */
export function weekStatus(w: TrackerWeek): { label: string; waitingOn: 'ff' | null } {
  if (liveInvoice(w)) return { label: w.invoice!.status === 'approved' ? 'Statement approved' : 'Statement waiting for approval', waitingOn: w.invoice!.status === 'approved' ? null : 'ff' };
  if (Number(w.pending_hours) > 0) return { label: `${Number(w.pending_hours)} hours still being approved`, waitingOn: 'ff' };
  if (w.ready) return { label: w.invoice?.status === 'declined' ? 'Statement cancelled, to be created again' : 'Statement not created yet', waitingOn: 'ff' };
  return { label: 'No hours', waitingOn: null };
}
/** Things waiting on the viewer. The agency never has any: FRG creates and approves the statements. */
export function pendingActions(invoices: TrackerInvoice[], weeks: TrackerWeek[], side: 'agency' | 'staff'): number {
  if (side === 'agency') return 0;
  return weeks.filter((w) => !liveInvoice(w) && weekStatus(w).waitingOn === 'ff').length + invoices.filter((i) => i.status === 'submitted').length;
}
export type TrackerSummary = { overdueCount: number; totalApproved: number; paid: number; unpaidCount: number; pendingApproval: number; pendingCount: number; outstanding: number };
export function trackerSummary(invoices: TrackerInvoice[]): TrackerSummary {
  const approved = invoices.filter((i) => i.status === 'approved'), pending = invoices.filter((i) => i.status === 'submitted');
  const sum = (rows: TrackerInvoice[], f: (i: TrackerInvoice) => number) => Math.round(rows.reduce((n, i) => n + Number(f(i) || 0), 0) * 100) / 100;
  return { overdueCount: approved.filter((i) => i.overdue).length, totalApproved: sum(approved, (i) => i.total), paid: sum(approved, (i) => i.paid_amount), unpaidCount: approved.filter((i) => Number(i.balance) > 0).length,
    pendingApproval: sum(pending, (i) => i.total), pendingCount: pending.length, outstanding: sum(approved, (i) => i.balance) };
}
export type TrackerFilter = { project: string; week: string; approval: string; payment: string };
export function filterInvoices(invoices: TrackerInvoice[], f: Partial<TrackerFilter>): TrackerInvoice[] {
  return invoices.filter((i) => (!f.project || i.project_id === f.project) && (!f.week || i.week_start === f.week) && (!f.approval || i.status === f.approval) && (!f.payment || payStatus(i) === f.payment));
}
