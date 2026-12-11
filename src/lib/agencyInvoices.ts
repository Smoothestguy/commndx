// Agency weekly time review and the invoice tracker: the pure rules shared by the agency portal and the FF side.
// Workflow: FF publishes a week -> the agency approves or disputes each person -> invoice -> FF approval -> payments.
import type { InvoiceStatus, WeekLine, WeekStatement } from './agencyTaskOrder';

export type ReviewState = 'none' | 'to_review' | 'changed' | 'approved' | 'disputed' | 'resolved';
export type LineReview = { state: ReviewState; note: string | null; resolution_note: string | null; decided_at: string | null; resolved_at: string | null; reviewed_hours: number | null };
export type ReviewCounts = { to_review: number; approved: number; disputed: number; resolved: number };
export type ReviewedLine = WeekLine & { review: LineReview };
export type ReviewedWeek = Omit<WeekStatement, 'lines'> & { lines: ReviewedLine[]; published: boolean; published_at: string | null; review: ReviewCounts; ready: boolean };
export const REVIEW_LABEL: Record<ReviewState, string> = {
  none: '', to_review: 'To review', changed: 'Hours changed, review again', approved: 'Approved', disputed: 'Disputed', resolved: 'Dispute answered',
};
/** What the agency can still do on a line. Nothing once the week is invoiced. */
export function reviewActions(state: ReviewState, invoiced: boolean): ('approve' | 'dispute' | 'undo')[] {
  if (invoiced || state === 'none') return [];
  if (state === 'disputed') return ['undo', 'approve'];
  if (state === 'approved') return ['dispute'];
  if (state === 'resolved') return ['approve', 'dispute', 'undo'];
  return ['approve', 'dispute'];
}

type BlockWeek = { published: boolean; pending_hours: number; total: number; can_invoice: boolean; review: ReviewCounts; invoice: { status: InvoiceStatus } | null };
/** Why the agency cannot invoice this week yet, or null. Approved time and answered disputes never block; an open dispute and unreviewed time do. */
export function weekBlock(w: BlockWeek): string | null {
  if (w.invoice && w.invoice.status !== 'declined') return w.invoice.status === 'approved' ? 'This week was invoiced and approved.' : 'This week was invoiced. Fairfield Response Group is reviewing it.';
  if (!w.published) return 'Fairfield Response Group has not published this week yet.';
  if (w.review.disputed > 0) return `${w.review.disputed === 1 ? 'A dispute is' : `${w.review.disputed} disputes are`} open. Undo ${w.review.disputed === 1 ? 'it' : 'them'}, or wait for Fairfield Response Group to answer.`;
  if (w.review.to_review > 0) return `Approve or dispute each person's time first (${w.review.to_review} left).`;
  if (w.pending_hours > 0) return `Fairfield Response Group is still approving ${w.pending_hours} hours for this week.`;
  if (w.total <= 0) return 'There are no approved hours to invoice for this week.';
  if (!w.can_invoice) return 'Only your agency admin can submit the invoice.';
  return null;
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
/** What a published week is waiting on. */
export function weekStatus(w: TrackerWeek): { label: string; waitingOn: 'agency' | 'ff' | null } {
  if (liveInvoice(w)) return { label: w.invoice!.status === 'approved' ? 'Invoiced and approved' : 'Invoiced, waiting for approval', waitingOn: w.invoice!.status === 'approved' ? null : 'ff' };
  if (w.review.disputed > 0) return { label: `${w.review.disputed} disputed`, waitingOn: 'ff' };
  if (w.review.to_review > 0) return { label: `${w.review.to_review} to review`, waitingOn: 'agency' };
  if (w.ready) return { label: w.invoice?.status === 'declined' ? 'Invoice declined, submit again' : 'Ready to invoice', waitingOn: 'agency' };
  return { label: 'No hours', waitingOn: null };
}
/** Things waiting on the viewer: the agency's reviews and invoices to submit, or FF's disputes to answer and invoices to approve. */
export function pendingActions(invoices: TrackerInvoice[], weeks: TrackerWeek[], side: 'agency' | 'staff'): number {
  if (side === 'agency') return weeks.filter((w) => weekStatus(w).waitingOn === 'agency').length;
  return weeks.filter((w) => !liveInvoice(w) && w.review.disputed > 0).length + invoices.filter((i) => i.status === 'submitted').length;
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
