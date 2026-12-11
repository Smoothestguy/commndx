import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WeekPicker, WeekStatementView } from '@/components/agency-portal/WeekStatementView';
import { useAgencyInvoicesStaff, useAgencyWeekStaff, useDecideAgencyInvoice, type StaffInvoice, type StaffTaskOrder } from '@/hooks/useAgencyPortal';
import { INVOICE_LABEL, mondayOf, money } from '@/lib/agencyTaskOrder';
import { formatLocalDate } from '@/lib/dateUtils';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function InvoiceRow({ inv, vendorId, canApprove }: { inv: StaffInvoice; vendorId: string; canApprove: boolean }) {
  const decide = useDecideAgencyInvoice(vendorId);
  const [open, setOpen] = useState(inv.status === 'submitted');
  const [declining, setDeclining] = useState(false), [note, setNote] = useState('');
  const changed = inv.status === 'submitted' && inv.current_total !== null && Number(inv.current_total) !== Number(inv.total);
  const fail = (e: unknown) => toast.error((e as Error).message);
  return (
    <li className="space-y-2 p-3 text-sm" data-testid="agency-invoice-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><p className="break-words font-medium">{inv.task_order_number} · week of {formatLocalDate(inv.week_start, 'MMM d, yyyy')} · {money(inv.total)}</p>
          <p className="break-words text-muted-foreground">{[inv.location_name, inv.agency_number ? `agency invoice ${inv.agency_number}` : null, `submitted ${new Date(inv.submitted_at).toLocaleDateString()}`].filter(Boolean).join(' · ')}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={inv.status === 'submitted' ? 'default' : 'secondary'}>{INVOICE_LABEL[inv.status]}</Badge>
          <Button variant="ghost" size="sm" className="min-h-10" onClick={() => setOpen(!open)}>{open ? 'Hide statement' : 'Show statement'}</Button>
        </div>
      </div>
      {inv.vendor_bill_id && <p>Vendor bill <Link className="text-primary underline underline-offset-4" to={`/vendor-bills/${inv.vendor_bill_id}`}>{inv.vendor_bill_number}</Link> was created (open, not paid). Map and sync it from Vendor Bills as usual.</p>}
      {inv.status === 'declined' && inv.shared_note && <p className="break-words text-muted-foreground">Note sent to the agency: {inv.shared_note}</p>}
      {open && <WeekStatementView week={inv.statement} />}
      {changed && <p role="alert" className="rounded-md border border-destructive/50 p-2 text-destructive">The approved hours changed after this was submitted: the statement is now {money(inv.current_total)}. Decline it so the agency can submit again.</p>}
      {inv.status === 'submitted' && (canApprove ? (declining ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); decide.mutate({ id: inv.id, approve: false, note }, { onSuccess: () => toast.success('Invoice declined'), onError: fail }); }}>
          <div className="min-w-0 flex-1 basis-56 space-y-1"><Label htmlFor={`inv-note-${inv.id}`}>Note for the agency (they will see this)</Label><Input id={`inv-note-${inv.id}`} value={note} required minLength={2} maxLength={500} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" className="min-h-10" disabled={decide.isPending}>Decline invoice</Button><Button type="button" variant="ghost" className="min-h-10" onClick={() => setDeclining(false)}>Cancel</Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="min-h-10" disabled={decide.isPending || changed} onClick={() => decide.mutate({ id: inv.id, approve: true, note: '' },
            { onSuccess: (r) => toast.success(`Approved. Vendor bill ${r.vendor_bill_number ?? ''} created. Nothing was paid.`), onError: fail })}>Approve and create vendor bill</Button>
          <Button size="sm" variant="outline" className="min-h-10" disabled={decide.isPending} onClick={() => setDeclining(true)}>Decline</Button>
        </div>
      )) : <p className="text-muted-foreground">Only an admin can approve agency invoices.</p>)}
    </li>
  );
}

/** FF side: an agency's weekly statements at the agency rate, and the invoices it submitted. */
export function AgencyInvoicesCard({ vendorId, orders, canApprove }: { vendorId: string; orders: StaffTaskOrder[]; canApprove: boolean }) {
  const invoices = useAgencyInvoicesStaff(vendorId);
  const issued = orders.filter((o) => o.current_version > 0);
  const thisWeek = mondayOf(today());
  const [orderId, setOrderId] = useState<string | undefined>(issued[0]?.id);
  const [week, setWeek] = useState(thisWeek);
  const statement = useAgencyWeekStaff(orderId, week);
  const waiting = (invoices.data ?? []).filter((i) => i.status === 'submitted').length;
  return (
    <Card data-testid="agency-invoices-card">
      <CardHeader><CardTitle className="text-lg">Statements and invoices{waiting ? ` · ${waiting} to approve` : ''}</CardTitle>
        <CardDescription>Approved hours priced at the agency rate, per week. An approved invoice becomes a vendor bill; nothing is paid automatically.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        {invoices.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : invoices.isError ? <p role="alert" className="text-sm text-destructive">Could not load invoices.</p>
          : !invoices.data?.length ? <p className="text-sm text-muted-foreground">No invoices submitted yet.</p>
          : <ul className="divide-y rounded-md border">{invoices.data.map((i) => <InvoiceRow key={i.id} inv={i} vendorId={vendorId} canApprove={canApprove} />)}</ul>}
        {issued.length > 0 && (
          <div className="space-y-3 rounded-md border p-3" data-testid="agency-statement-viewer">
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
              <div className="space-y-1"><Label htmlFor="stmt-order">Weekly statement for</Label>
                <Select value={orderId} onValueChange={setOrderId}><SelectTrigger id="stmt-order"><SelectValue placeholder="Choose a task order" /></SelectTrigger>
                  <SelectContent>{issued.map((o) => <SelectItem key={o.id} value={o.id}>{o.number} · {o.title}</SelectItem>)}</SelectContent></Select></div>
              <WeekPicker weekStart={week} onChange={setWeek} max={thisWeek} />
            </div>
            {statement.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : statement.isError || !statement.data ? <p role="alert" className="text-sm text-destructive">Could not load the statement.</p> : <WeekStatementView week={statement.data} />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
