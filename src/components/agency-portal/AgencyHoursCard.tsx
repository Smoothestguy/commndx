import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAgencyHoursPortal, useAgencyInvoicesPortal, useAgencyWeekReview, useSubmitAgencyInvoice } from '@/hooks/useAgencyPortal';
import { reviewActions, weekBlock, type ReviewedLine } from '@/lib/agencyInvoices';
import { CHECKIN_LABEL, INVOICE_LABEL, mondayOf, money, proposalLabel } from '@/lib/agencyTaskOrder';
import { weekRangeUS } from '@/lib/emailTemplates';
import { formatLocalDate } from '@/lib/dateUtils';
import { LineReviewStatus, NoteAction } from './LineReview';
import { WeekPicker, WeekStatementView } from './WeekStatementView';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The agency's side of a task order week: FF publishes the week, the agency approves or disputes each person's time, then invoices it. */
export function AgencyHoursCard({ taskOrderId }: { taskOrderId: string }) {
  const thisWeek = mondayOf(today());
  const [params] = useSearchParams();
  const asked = params.get('week');
  const [week, setWeek] = useState(asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? mondayOf(asked) : thisWeek);
  const q = useAgencyHoursPortal(taskOrderId, week);
  const invoices = useAgencyInvoicesPortal(taskOrderId);
  const submit = useSubmitAgencyInvoice(taskOrderId);
  const review = useAgencyWeekReview(taskOrderId);
  const [number, setNumber] = useState('');
  const w = q.data;
  const block = w ? weekBlock(w) : null;
  const invoiced = !!w?.invoice && w.invoice.status !== 'declined';
  const fail = (e: unknown) => toast.error((e as Error).message);
  const act = (personnel: string | null, action: 'approve' | 'dispute' | 'undo', note?: string) =>
    review.mutate({ weekStart: week, personnel, action, note }, { onSuccess: () => toast.success(action === 'approve' ? 'Approved' : action === 'dispute' ? 'Dispute sent to Fairfield Response Group' : 'Dispute undone'), onError: fail });
  return (
    <Card data-testid="agency-hours">
      <CardHeader><CardTitle className="text-lg">Weekly time and invoices</CardTitle>
        <CardDescription>Fairfield Response Group publishes each finished week. Approve or dispute each person's time, then submit one invoice for the week at this task order's rates.</CardDescription></CardHeader>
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
        {q.isLoading ? <p className="text-sm text-muted-foreground">Loading the week…</p> : q.isError || !w ? <p role="alert" className="text-sm text-destructive">Could not load the week. Reload to try again.</p> : <>
          {w.published && <>
            {!invoiced && w.review.to_review > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <span>{w.review.to_review} {w.review.to_review === 1 ? 'person' : 'people'} to review for {weekRangeUS(w.week_start)}.</span>
                <Button size="sm" className="min-h-10" disabled={review.isPending} onClick={() => act(null, 'approve')}>Approve all remaining</Button>
              </div>
            )}
            <WeekStatementView week={w} lineExtra={(l) => {
              const line = l as ReviewedLine, can = reviewActions(line.review.state, invoiced);
              return (
                <LineReviewStatus line={line}>
                  {can.length > 0 && <div className="flex flex-wrap gap-2">
                    {can.includes('approve') && <Button size="sm" className="min-h-10" disabled={review.isPending} onClick={() => act(line.personnel_id, 'approve')}>Approve</Button>}
                    {can.includes('undo') && <Button size="sm" variant="outline" className="min-h-10" disabled={review.isPending} onClick={() => act(line.personnel_id, 'undo')}>Undo dispute</Button>}
                    {can.includes('dispute') && <NoteAction id={`dispute-${line.personnel_id}`} label="Dispute" submit="Send dispute" placeholder="What is wrong with this time?" busy={review.isPending} onSubmit={(note) => act(line.personnel_id, 'dispute', note)} />}
                  </div>}
                </LineReviewStatus>
              );
            }} />
          </>}
          {w.invoice && (
            <p className="rounded-md border p-3 text-sm" data-testid="agency-week-invoice">Invoice {[w.invoice.number, w.invoice.agency_number ? `(your no. ${w.invoice.agency_number})` : null].filter(Boolean).join(' ')} for {money(w.invoice.total)}: {INVOICE_LABEL[w.invoice.status]}
              {w.invoice.status === 'approved' && w.invoice.paid ? ' and paid.' : '.'}{w.invoice.due_date && !w.invoice.paid ? ` Due ${formatLocalDate(w.invoice.due_date, 'MMM d, yyyy')}.` : ''}{w.invoice.shared_note ? ` Note from Fairfield Response Group: ${w.invoice.shared_note}` : ''}</p>
          )}
          {block ? (!invoiced && <p className="text-sm text-muted-foreground" data-testid="agency-invoice-block">{block}</p>) : (
            <form className="flex flex-wrap items-end gap-2 rounded-md border p-3" data-testid="agency-invoice-form" onSubmit={(e) => { e.preventDefault();
              submit.mutate({ weekStart: w.week_start, number, total: w.total }, { onSuccess: () => { toast.success('Invoice submitted. Fairfield Response Group will review it.'); setNumber(''); }, onError: fail }); }}>
              <div className="min-w-0 flex-1 basis-48 space-y-1"><Label htmlFor="inv-number">Your own invoice number (optional)</Label><Input id="inv-number" value={number} maxLength={60} onChange={(e) => setNumber(e.target.value)} /></div>
              <Button type="submit" className="min-h-10" disabled={submit.isPending}>{submit.isPending ? 'Submitting…' : `Submit invoice for ${money(w.total)}`}</Button>
            </form>
          )}
        </>}
        {!!invoices.data?.length && (
          <div className="space-y-1"><h3 className="text-sm font-medium">Invoices for this task order</h3>
            <ul className="divide-y rounded-md border" data-testid="agency-invoices">{invoices.data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <button type="button" className="min-h-10 text-left text-primary underline-offset-4 hover:underline" onClick={() => setWeek(i.week_start!)}>{weekRangeUS(i.week_start!)}{i.number ? ` · ${i.number}` : ''}</button>
                <span>{money(i.total)} · {INVOICE_LABEL[i.status]}{i.status === 'approved' && i.paid ? ', paid' : ''}</span>
              </li>
            ))}</ul></div>
        )}
      </CardContent>
    </Card>
  );
}
