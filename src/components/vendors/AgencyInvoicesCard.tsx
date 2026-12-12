import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InvoiceTracker, TrackerWeeks } from '@/components/agency-portal/InvoiceTracker';
import { NoteAction } from '@/components/agency-portal/LineReview';
import { WeekPicker, WeekStatementView } from '@/components/agency-portal/WeekStatementView';
import { sendAgencyApprovalEmail, useAgencyTrackerStaff, useAgencyWeekStaff, useDecideAgencyInvoice, useGenerateAgencyStatement, usePublishAgencyWeek, useRecordAgencyPayment, type StaffTaskOrder } from '@/hooks/useAgencyPortal';
import { statementBlock, type TrackerInvoice } from '@/lib/agencyInvoices';
import { addDays, mondayOf, money } from '@/lib/agencyTaskOrder';
import { weekRangeUS } from '@/lib/emailTemplates';
import { useQueryClient } from '@tanstack/react-query';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fail = (e: unknown) => toast.error((e as Error).message);

function PaymentForm({ inv, vendorId, onDone }: { inv: TrackerInvoice; vendorId: string; onDone: () => void }) {
  const pay = useRecordAgencyPayment(vendorId);
  const [date, setDate] = useState(today()), [amount, setAmount] = useState(String(inv.balance)), [reference, setReference] = useState(''), [method, setMethod] = useState('Check');
  const n = Number(amount), ok = Number.isFinite(n) && n > 0 && n <= Number(inv.balance) && !!date;
  return (
    <form className="grid gap-2 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end" data-testid="agency-payment-form" onSubmit={(e) => { e.preventDefault();
      pay.mutate({ invoiceId: inv.id, date, amount: n, reference, method }, { onSuccess: () => { toast.success('Payment recorded'); onDone(); }, onError: fail }); }}>
      <div className="space-y-1"><Label htmlFor={`pay-date-${inv.id}`}>Payment date</Label><Input id={`pay-date-${inv.id}`} type="date" value={date} max={today()} required onChange={(e) => setDate(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor={`pay-amount-${inv.id}`}>Amount (balance {money(Number(inv.balance))})</Label><Input id={`pay-amount-${inv.id}`} type="number" inputMode="decimal" step="0.01" min="0.01" max={inv.balance} value={amount} required onChange={(e) => setAmount(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor={`pay-method-${inv.id}`}>Method</Label>
        <Select value={method} onValueChange={setMethod}><SelectTrigger id={`pay-method-${inv.id}`}><SelectValue /></SelectTrigger>
          <SelectContent>{['Check', 'ACH', 'Wire', 'Other'].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1"><Label htmlFor={`pay-ref-${inv.id}`}>Reference</Label><Input id={`pay-ref-${inv.id}`} value={reference} maxLength={80} placeholder="Check or transfer number" onChange={(e) => setReference(e.target.value)} /></div>
      <div className="flex gap-2"><Button type="submit" className="min-h-10" disabled={!ok || pay.isPending}>Record payment</Button><Button type="button" variant="ghost" className="min-h-10" onClick={onDone}>Cancel</Button></div>
      <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-5">This only records a payment you already made. It is saved on the vendor bill and the agency sees the date, amount and reference.</p>
    </form>
  );
}

function InvoiceActions({ inv, vendorId, canApprove }: { inv: TrackerInvoice; vendorId: string; canApprove: boolean }) {
  const decide = useDecideAgencyInvoice(vendorId);
  const qc = useQueryClient();
  const [paying, setPaying] = useState(false), [mailing, setMailing] = useState(false);
  const changed = inv.status === 'submitted' && inv.current_total != null && Number(inv.current_total) !== Number(inv.total);
  const email = async () => {
    setMailing(true);
    try {
      const r = await sendAgencyApprovalEmail(inv.id);
      toast.success(r.test ? 'Made-up agency: no email was sent.' : r.already ? 'The approval email was already sent.' : `Approval email sent to ${r.sent} ${r.sent === 1 ? 'person' : 'people'}.`);
    } catch (e) { toast.error(`${(e as Error).message}. Use "Send approval email" to try again.`); }
    finally { setMailing(false); qc.invalidateQueries({ queryKey: ['agency-tracker-staff', vendorId] }); }
  };
  return (
    <div className="space-y-2">
      {inv.vendor_bill_id && <p>Vendor bill <Link className="text-primary underline underline-offset-4" to={`/vendor-bills/${inv.vendor_bill_id}`}>{inv.vendor_bill_number}</Link>. Map and sync it from Vendor Bills as usual; nothing is paid automatically.</p>}
      {changed && <p role="alert" className="rounded-md border border-destructive/50 p-2 text-destructive">The approved hours changed after this statement was created: the week is now {money(Number(inv.current_total))}. Cancel it and create the statement again.</p>}
      {inv.status === 'submitted' && (canApprove ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="min-h-10" disabled={decide.isPending || changed} onClick={() => decide.mutate({ id: inv.id, approve: true, note: '' },
            { onSuccess: (r) => { toast.success(`Approved. Vendor bill ${r.vendor_bill_number ?? ''} created. Nothing was paid.`); void email(); }, onError: fail })}>Approve and create vendor bill</Button>
          <NoteAction id={`decline-${inv.id}`} label="Cancel statement" submit="Cancel statement" placeholder="Why it is cancelled (the agency sees this)" busy={decide.isPending}
            onSubmit={(note) => decide.mutate({ id: inv.id, approve: false, note }, { onSuccess: () => toast.success('Statement cancelled. Create it again when the hours are right.'), onError: fail })} />
        </div>
      ) : <p className="text-muted-foreground">Only an admin can approve agency statements.</p>)}
      {inv.status === 'approved' && (
        <div className="flex flex-wrap items-center gap-2">
          {Number(inv.balance) > 0 && !paying && <Button size="sm" variant="outline" className="min-h-10" onClick={() => setPaying(true)}>Record payment</Button>}
          {inv.approval_email_at ? <span className="text-muted-foreground">Approval email sent {new Date(inv.approval_email_at).toLocaleString()}</span>
            : canApprove ? <Button size="sm" variant="outline" className="min-h-10" disabled={mailing} onClick={() => void email()}>{mailing ? 'Sending…' : 'Send approval email'}</Button>
            : <span className="text-muted-foreground">Approval email not sent yet</span>}
        </div>
      )}
      {paying && <PaymentForm inv={inv} vendorId={vendorId} onDone={() => setPaying(false)} />}
    </div>
  );
}

/** FF side: publish an agency's week, create its statement from FF-approved hours, approve it and track payments. The agency only reads. */
export function AgencyInvoicesCard({ vendorId, vendorName, orders, canApprove }: { vendorId: string; vendorName: string; orders: StaffTaskOrder[]; canApprove: boolean }) {
  const tracker = useAgencyTrackerStaff(vendorId);
  const issued = orders.filter((o) => o.current_version > 0);
  const thisWeek = mondayOf(today());
  const [orderId, setOrderId] = useState<string | undefined>(issued[0]?.id);
  const [week, setWeek] = useState(addDays(thisWeek, -7));
  const statement = useAgencyWeekStaff(orderId, week);
  const publish = usePublishAgencyWeek(vendorId), generate = useGenerateAgencyStatement(vendorId);
  const w = statement.data;
  const over = week < thisWeek;
  const block = w ? statementBlock({ week_over: over, pending_hours: w.pending_hours, total: w.total, invoice: w.invoice }) : null;
  return (
    <>
      <Card data-testid="agency-weekly-time">
        <CardHeader><CardTitle className="text-lg">Weekly time</CardTitle>
          <CardDescription>Fairfield adds and approves all hours. Publish a finished week so the agency sees its amounts, then create the week's statement from the approved hours. The agency can only view it, download it and send a question.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {tracker.data && <TrackerWeeks weeks={tracker.data.weeks} openLabel="Open" onOpen={(x) => { setOrderId(x.task_order_id); setWeek(x.week_start); }} />}
          {issued.length === 0 ? <p className="text-sm text-muted-foreground">Issue a task order to publish its weeks.</p> : (
            <div className="space-y-3 rounded-md border p-3" data-testid="agency-statement-viewer">
              <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                <div className="space-y-1"><Label htmlFor="stmt-order">Task order</Label>
                  <Select value={orderId} onValueChange={setOrderId}><SelectTrigger id="stmt-order"><SelectValue placeholder="Choose a task order" /></SelectTrigger>
                    <SelectContent>{issued.map((o) => <SelectItem key={o.id} value={o.id}>{o.number} · {o.title}</SelectItem>)}</SelectContent></Select></div>
                <WeekPicker weekStart={week} onChange={setWeek} max={thisWeek} />
              </div>
              {statement.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : statement.isError || !w ? <p role="alert" className="text-sm text-destructive">Could not load the week.</p> : <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span data-testid="agency-week-published">{w.published ? `Published ${w.published_at ? new Date(w.published_at).toLocaleDateString() : ''}. The agency sees this week's hours and amounts.`
                    : over ? 'Not published. The agency sees the hours so far, without amounts.' : 'The week is not over yet.'}</span>
                  {w.published ? (!w.invoice && <Button size="sm" variant="outline" className="min-h-10" disabled={publish.isPending} onClick={() => publish.mutate({ taskOrderId: orderId!, weekStart: week, publish: false }, { onSuccess: () => toast.success('Week taken back'), onError: fail })}>Take back</Button>)
                    : over && <Button size="sm" className="min-h-10" disabled={publish.isPending || w.hours <= 0} onClick={() => publish.mutate({ taskOrderId: orderId!, weekStart: week, publish: true },
                      { onSuccess: (r) => toast.success(Number(r.pending_hours) > 0 ? `Published. ${r.pending_hours} hours are still waiting for your approval and are not included.` : `Published ${weekRangeUS(week)} to the agency.`), onError: fail })}>Publish week to the agency</Button>}
                </div>
                <WeekStatementView week={w} />
                {!w.invoice && w.hours > 0 && (block ? <p className="text-sm text-muted-foreground" data-testid="agency-statement-block">{block}</p> : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm" data-testid="agency-statement-generate">
                    <span>Create the statement for {weekRangeUS(week)} from {w.hours} approved hours: {money(w.total)}. It publishes the week and waits for an admin's approval.</span>
                    <Button size="sm" className="min-h-10" disabled={generate.isPending} onClick={() => generate.mutate({ taskOrderId: orderId!, weekStart: week },
                      { onSuccess: (r) => toast.success(`Statement ${r.number} created. An admin approves it below.`), onError: fail })}>{generate.isPending ? 'Creating…' : 'Create statement'}</Button>
                  </div>
                ))}
              </>}
            </div>
          )}
        </CardContent>
      </Card>
      <Card data-testid="agency-invoices-card">
        <CardHeader><CardTitle className="text-lg">Statements and payments</CardTitle>
          <CardDescription>Approving a statement emails the agency's admins and accounting, and creates an open vendor bill. Record payments here or on the vendor bill; nothing is paid automatically.</CardDescription></CardHeader>
        <CardContent>
          {tracker.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : tracker.isError || !tracker.data ? <p role="alert" className="text-sm text-destructive">Could not load invoices.</p>
            : <InvoiceTracker invoices={tracker.data.invoices} weeks={tracker.data.weeks} side="staff" agencyName={vendorName} actions={(i) => <InvoiceActions inv={i} vendorId={vendorId} canApprove={canApprove} />} />}
        </CardContent>
      </Card>
    </>
  );
}
