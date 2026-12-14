import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PAY_LABEL, filterInvoices, payStatus, pendingActions, trackerSummary, weekStatus, type TrackerInvoice, type TrackerWeek } from '@/lib/agencyInvoices';
import { INVOICE_LABEL, money } from '@/lib/agencyTaskOrder';
import { weekRangeUS } from '@/lib/emailTemplates';
import { formatLocalDate } from '@/lib/dateUtils';
import { WeekStatementView } from './WeekStatementView';

const ALL = 'all';
const FILTERS = ['project', 'week', 'approval', 'payment'] as const;

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border p-3" data-testid="tracker-stat">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="break-words text-lg font-semibold leading-tight">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Published weeks and what each is waiting on. */
export function TrackerWeeks({ weeks, onOpen, openLabel }: { weeks: TrackerWeek[]; onOpen: (w: TrackerWeek) => void; openLabel: string }) {
  if (!weeks.length) return <p className="text-sm text-muted-foreground" data-testid="tracker-weeks-empty">No weeks have been published yet.</p>;
  return (
    <ul className="divide-y rounded-md border" data-testid="tracker-weeks">{weeks.map((w) => {
      const st = weekStatus(w);
      return (
        <li key={`${w.task_order_id}:${w.week_start}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <div className="min-w-0">
            <p className="break-words font-medium">{weekRangeUS(w.week_start)}</p>
            <p className="break-words text-muted-foreground">{[w.project_name, w.location_name, w.task_order_number, `${Number(w.hours)} h`, money(Number(w.total))].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={st.waitingOn ? 'default' : 'secondary'} className="whitespace-normal text-left">{st.label}</Badge>
            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => onOpen(w)}>{openLabel}</Button>
          </div>
        </li>
      );
    })}</ul>
  );
}

/** Summary cards, filters and the invoice list with payment history. Shared by the agency portal and the FF side; `actions` adds FF's buttons. */
export function InvoiceTracker({ invoices, weeks, side, actions, agencyName }: { invoices: TrackerInvoice[]; weeks: TrackerWeek[]; side: 'agency' | 'staff'; actions?: (inv: TrackerInvoice) => ReactNode; agencyName: string }) {
  const download = async (i: TrackerInvoice) => {
    const { downloadAgencyStatement } = await import('@/utils/agencyStatementPdf');
    await downloadAgencyStatement(i.statement, { agency: agencyName, number: i.number, status: [INVOICE_LABEL[i.status], payStatus(i) ? PAY_LABEL[payStatus(i)!] : null].filter(Boolean).join(', '), site: i.location_name, project: i.project_name,
      invoiceDate: formatLocalDate(i.invoice_date, 'MMM d, yyyy'), dueDate: formatLocalDate(i.due_date, 'MMM d, yyyy'), netDays: i.net_days, paid: i.status === 'approved' ? Number(i.paid_amount) : null, balance: i.status === 'approved' ? Number(i.balance) : null });
  };
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? ''])) as Record<typeof FILTERS[number], string>;
  const set = (k: string, v: string) => setParams((prev) => { const n = new URLSearchParams(prev); if (v === ALL) n.delete(k); else n.set(k, v); return n; });
  const focus = params.get('invoice');
  const [open, setOpen] = useState<string | null>(focus);
  const s = trackerSummary(invoices);
  const rows = filterInvoices(invoices, f);
  const projects = [...new Map(invoices.filter((i) => i.project_id).map((i) => [i.project_id!, i.project_name ?? 'Project'])).entries()];
  const weekOptions = [...new Set(invoices.map((i) => i.week_start))].sort().reverse();
  const filtered = FILTERS.some((k) => f[k]);
  const pick = (id: string, label: string, key: typeof FILTERS[number], options: [string, string][]) => (
    <div className="space-y-1"><Label htmlFor={id}>{label}</Label>
      <Select value={f[key] || ALL} onValueChange={(v) => set(key, v)}><SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value={ALL}>All</SelectItem>{options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
  );
  return (
    <div className="space-y-4" data-testid="invoice-tracker">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Total approved" value={money(s.totalApproved)} />
        <Stat label="Paid" value={money(s.paid)} />
        <Stat label="Unpaid" value={String(s.unpaidCount)} hint={s.unpaidCount === 1 ? 'statement' : 'statements'} />
        <Stat label="Pending approval" value={money(s.pendingApproval)} hint={`${s.pendingCount} ${s.pendingCount === 1 ? 'statement' : 'statements'}`} />
        <Stat label="Outstanding balance" value={money(s.outstanding)} hint={s.overdueCount ? `${s.overdueCount} overdue` : undefined} />
        {side === 'staff' ? <Stat label="Pending actions" value={String(pendingActions(invoices, weeks, side))} hint="statements to create or approve" />
          : <Stat label="Overdue" value={String(s.overdueCount)} hint={s.overdueCount === 1 ? 'statement' : 'statements'} />}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {pick('trk-project', 'Project', 'project', projects)}
        {pick('trk-week', 'Week', 'week', weekOptions.map((w) => [w, weekRangeUS(w)]))}
        {pick('trk-approval', 'Approval status', 'approval', [['submitted', 'Pending approval'], ['approved', 'Approved'], ['declined', 'Cancelled']])}
        {pick('trk-payment', 'Payment status', 'payment', [['unpaid', 'Unpaid'], ['partial', 'Partly paid'], ['paid', 'Paid']])}
      </div>
      {!invoices.length ? <p className="text-sm text-muted-foreground">{side === 'agency' ? 'Fairfield Response Group has not created a statement yet.' : 'No statements created yet.'}</p>
        : !rows.length ? <p className="text-sm text-muted-foreground">No statements match these filters.{filtered && <Button variant="link" className="h-auto px-1 py-0" onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); FILTERS.forEach((k) => n.delete(k)); return n; })}>Clear filters</Button>}</p>
        : <ul className="divide-y rounded-md border" data-testid="tracker-invoices">{rows.map((i) => {
          const pay = payStatus(i), isOpen = open === i.id;
          return (
            <li key={i.id} className={`space-y-2 p-3 text-sm ${focus === i.id ? 'bg-primary/5' : ''}`} data-testid="tracker-invoice">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words font-medium">{i.number ?? 'Statement'} · {weekRangeUS(i.week_start)} · {money(Number(i.total))}</p>
                  <p className="break-words text-muted-foreground">{[i.project_name, i.location_name, i.task_order_number, i.agency_number ? `agency no. ${i.agency_number}` : null, `statement date ${formatLocalDate(i.invoice_date, 'MMM d, yyyy')}`, `Net ${i.net_days}`, `due ${formatLocalDate(i.due_date, 'MMM d, yyyy')}`].filter(Boolean).join(' · ')}</p>
                  {i.status === 'approved' && <p className="break-words text-muted-foreground">Approved{i.approved_by ? ` by ${i.approved_by}` : ''}{i.decided_at ? ` on ${new Date(i.decided_at).toLocaleDateString()}` : ''} · paid {money(Number(i.paid_amount))} · balance {money(Number(i.balance))}</p>}
                  {i.status === 'declined' && i.shared_note && <p className="break-words text-muted-foreground">{side === 'agency' ? 'Note from Fairfield Response Group' : 'Note shown to the agency'}: {i.shared_note}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={i.status === 'submitted' ? 'default' : i.status === 'declined' ? 'destructive' : 'secondary'} className="whitespace-normal text-left">{INVOICE_LABEL[i.status]}</Badge>
                  {pay && <Badge variant={pay === 'paid' ? 'default' : 'outline'}>{PAY_LABEL[pay]}</Badge>}
                  {i.overdue && <Badge variant="destructive" data-testid="tracker-overdue">Overdue</Badge>}
                  <Button type="button" variant="ghost" size="sm" className="min-h-10" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i.id)}>{isOpen ? 'Hide statement' : 'View statement'}</Button>
                </div>
              </div>
              {actions?.(i)}
              {isOpen && <div className="space-y-3">
                <div><h4 className="font-medium">Payment history</h4>
                  {!i.payments.length ? <p className="text-muted-foreground">{i.status === 'approved' ? 'No payments recorded yet.' : 'Payments are recorded after approval.'}</p>
                    : <ul className="divide-y rounded-md border" data-testid="tracker-payments">{i.payments.map((p, n) => (
                      <li key={n} className="flex flex-wrap justify-between gap-2 p-2"><span>{formatLocalDate(p.date, 'MMM d, yyyy')}{p.method ? ` · ${p.method}` : ''}{p.reference ? ` · ref ${p.reference}` : ''}</span><span className="font-medium">{money(Number(p.amount))}</span></li>
                    ))}</ul>}</div>
                <div><div className="mb-1 flex flex-wrap items-center justify-between gap-2"><h4 className="font-medium">Statement</h4>
                  <Button type="button" variant="outline" size="sm" className="min-h-10" data-testid="statement-download" onClick={() => void download(i)}><Download className="mr-1 h-4 w-4" aria-hidden />Download statement</Button></div>
                  <WeekStatementView week={i.statement} /></div>
              </div>}
            </li>
          );
        })}</ul>}
    </div>
  );
}
