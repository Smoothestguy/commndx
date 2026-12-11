import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAgencyHoursPortal, useAgencyInvoicesPortal, useSubmitAgencyInvoice } from '@/hooks/useAgencyPortal';
import { CHECKIN_LABEL, INVOICE_LABEL, invoiceBlock, mondayOf, money, proposalLabel } from '@/lib/agencyTaskOrder';
import { formatLocalDate } from '@/lib/dateUtils';
import { WeekPicker, WeekStatementView } from './WeekStatementView';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The agency's people on this task order: roster and check-in status, hours per day and week, the weekly statement and its invoice. */
export function AgencyHoursCard({ taskOrderId }: { taskOrderId: string }) {
  const thisWeek = mondayOf(today());
  const [week, setWeek] = useState(thisWeek);
  const q = useAgencyHoursPortal(taskOrderId, week);
  const invoices = useAgencyInvoicesPortal(taskOrderId);
  const submit = useSubmitAgencyInvoice(taskOrderId);
  const [number, setNumber] = useState('');
  const w = q.data;
  const block = w ? invoiceBlock(w) : null;
  return (
    <Card data-testid="agency-hours">
      <CardHeader><CardTitle className="text-lg">Hours and invoices</CardTitle>
        <CardDescription>Hours per day once Fairfield Response Group approves them, priced at this task order's rates. One invoice per week.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        {w && w.people.length > 0 && week === thisWeek && (
          <div className="space-y-1"><h3 className="text-sm font-medium">Today</h3>
            <ul className="divide-y rounded-md border" data-testid="agency-today">{w.people.map((p) => (
              <li key={p.personnel_id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span className="min-w-0 break-words"><span className="font-medium">{p.name}</span> <span className="text-muted-foreground">· {p.position}</span></span>
                <span className="flex flex-wrap gap-1.5">
                  <Badge variant="outline" className="whitespace-normal text-left">{proposalLabel('approved', p.roster).replace('Approved, ', '')}</Badge>
                  {p.checkin && <Badge variant="outline">{CHECKIN_LABEL[p.checkin] ?? p.checkin}</Badge>}
                  <Badge variant={p.arrived_today ? 'default' : 'outline'}>{p.arrived_today ? 'Arrived today' : 'No arrival today'}</Badge>
                  {p.hours_today > 0 && <Badge variant="outline">{p.hours_today} h today</Badge>}
                </span>
              </li>
            ))}</ul></div>
        )}
        <WeekPicker weekStart={week} onChange={setWeek} max={thisWeek} />
        {q.isLoading ? <p className="text-sm text-muted-foreground">Loading hours…</p> : q.isError || !w ? <p role="alert" className="text-sm text-destructive">Could not load the hours. Reload to try again.</p> : <>
          <WeekStatementView week={w} />
          {w.invoice && (
            <p className="rounded-md border p-3 text-sm" data-testid="agency-week-invoice">Invoice{w.invoice.agency_number ? ` ${w.invoice.agency_number}` : ''} for {money(w.invoice.total)}: {INVOICE_LABEL[w.invoice.status]}
              {w.invoice.status === 'approved' ? (w.invoice.paid ? ' and paid.' : '. Payment follows the task order payment terms.') : '.'}{w.invoice.shared_note ? ` Note from Fairfield Response Group: ${w.invoice.shared_note}` : ''}</p>
          )}
          {block ? ((w.lines.some((l) => l.hours > 0) || w.pending_hours > 0) && !(w.invoice && w.invoice.status !== 'declined') && <p className="text-sm text-muted-foreground" data-testid="agency-invoice-block">{block}</p>) : (
            <form className="flex flex-wrap items-end gap-2 rounded-md border p-3" onSubmit={(e) => { e.preventDefault();
              submit.mutate({ weekStart: w.week_start, number, total: w.total }, { onSuccess: () => { toast.success('Invoice submitted. Fairfield Response Group will review it.'); setNumber(''); }, onError: (err) => toast.error((err as Error).message) }); }}>
              <div className="min-w-0 flex-1 basis-48 space-y-1"><Label htmlFor="inv-number">Your invoice number (optional)</Label><Input id="inv-number" value={number} maxLength={60} onChange={(e) => setNumber(e.target.value)} /></div>
              <Button type="submit" className="min-h-10" disabled={submit.isPending}>{submit.isPending ? 'Submitting…' : `Submit invoice for ${money(w.total)}`}</Button>
            </form>
          )}
        </>}
        {!!invoices.data?.length && (
          <div className="space-y-1"><h3 className="text-sm font-medium">Invoices</h3>
            <ul className="divide-y rounded-md border" data-testid="agency-invoices">{invoices.data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <button type="button" className="min-h-10 text-left text-primary underline-offset-4 hover:underline" onClick={() => setWeek(i.week_start!)}>Week of {formatLocalDate(i.week_start!, 'MMM d, yyyy')}{i.agency_number ? ` · ${i.agency_number}` : ''}</button>
                <span>{money(i.total)} · {INVOICE_LABEL[i.status]}{i.status === 'approved' && i.paid ? ', paid' : ''}</span>
              </li>
            ))}</ul></div>
        )}
      </CardContent>
    </Card>
  );
}
