import { useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Download, MessageCircleQuestion } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { AgencyOutlet } from './AgencyShell';
import { useAgencyHoursPortal, useAgencyHoursQuestion, useAgencyInvoicesPortal } from '@/hooks/useAgencyPortal';
import { QUESTION_MAX, agencyWeekNote, questionProblem } from '@/lib/agencyInvoices';
import { CHECKIN_LABEL, INVOICE_LABEL, mondayOf, money, proposalLabel, type WeekLine } from '@/lib/agencyTaskOrder';
import { weekRangeUS } from '@/lib/emailTemplates';
import { formatLocalDate } from '@/lib/dateUtils';
import { WeekPicker, WeekStatementView } from './WeekStatementView';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const EVERYONE = 'week';

/** "Question about these hours": a message to Fairfield staff about a week, optionally about one person. It changes no time. */
export function HoursQuestion({ taskOrderId, weekStart, lines }: { taskOrderId: string; weekStart: string; lines: WeekLine[] }) {
  const ask = useAgencyHoursQuestion(taskOrderId);
  const [open, setOpen] = useState(false), [who, setWho] = useState(EVERYONE), [text, setText] = useState('');
  const problem = questionProblem(text);
  if (!open) return <Button type="button" variant="outline" className="min-h-11" data-testid="hours-question-open" onClick={() => setOpen(true)}><MessageCircleQuestion className="mr-1 h-4 w-4" aria-hidden />Question about these hours</Button>;
  return (
    <form className="space-y-3 rounded-md border p-3" data-testid="hours-question-form" onSubmit={(e) => { e.preventDefault(); if (problem) return;
      ask.mutate({ weekStart, personnel: who === EVERYONE ? null : who, message: text.trim() }, { onSuccess: () => { toast.success('Sent to Fairfield Response Group. They will check the hours and get back to you.'); setText(''); setWho(EVERYONE); setOpen(false); }, onError: (err) => toast.error((err as Error).message) }); }}>
      <p className="text-sm text-muted-foreground">Your question goes to Fairfield Response Group for the week of {weekRangeUS(weekStart)}. It does not change any hours; they decide any correction.</p>
      {lines.length > 0 && <div className="space-y-1"><Label htmlFor="hq-who">About</Label>
        <Select value={who} onValueChange={setWho}><SelectTrigger id="hq-who" className="min-h-11"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={EVERYONE}>The whole week</SelectItem>{lines.map((l) => <SelectItem key={l.personnel_id} value={l.personnel_id}>{l.name}</SelectItem>)}</SelectContent></Select></div>}
      <div className="space-y-1"><Label htmlFor="hq-text">Your question</Label>
        <Textarea id="hq-text" value={text} maxLength={QUESTION_MAX} rows={3} required placeholder="Which day and what looks wrong?" onChange={(e) => setText(e.target.value)} /></div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={!!problem || ask.isPending}>{ask.isPending ? 'Sending…' : 'Send question'}</Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

/** The agency's read-only week: daily hours per person as Fairfield recorded and approved them, the statement Fairfield created, and a way to ask about the hours. */
export function AgencyHoursCard({ taskOrderId }: { taskOrderId: string }) {
  const { me } = useOutletContext<AgencyOutlet>();
  const thisWeek = mondayOf(today());
  const [params] = useSearchParams();
  const asked = params.get('week');
  const [week, setWeek] = useState(asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? mondayOf(asked) : thisWeek);
  const q = useAgencyHoursPortal(taskOrderId, week);
  const invoices = useAgencyInvoicesPortal(taskOrderId);
  const w = q.data;
  const live = w?.invoice && w.invoice.status !== 'declined' ? w.invoice : null;
  const download = async () => {
    if (!live?.statement) return;
    const { downloadAgencyStatement } = await import('@/utils/agencyStatementPdf');
    await downloadAgencyStatement(live.statement, { agency: me.agency_name, number: live.number, status: INVOICE_LABEL[live.status], dueDate: live.due_date ? formatLocalDate(live.due_date, 'MMM d, yyyy') : null });
  };
  return (
    <Card data-testid="agency-hours">
      <CardHeader><CardTitle className="text-lg">Weekly hours and statement</CardTitle>
        <CardDescription>Fairfield Response Group records and approves all hours, then creates one statement per week at this task order's rates. You can view and download it here. Nothing on this page changes hours.</CardDescription></CardHeader>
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
          <p className="text-sm text-muted-foreground" data-testid="agency-week-note">{agencyWeekNote(w)}</p>
          <WeekStatementView week={live?.statement ?? w} hoursOnly={!live && !w.published} />
          {w.invoice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm" data-testid="agency-week-invoice">
              <p className="min-w-0 break-words">Statement {w.invoice.number ?? ''} for {money(w.invoice.total)}: {INVOICE_LABEL[w.invoice.status]}
                {w.invoice.status === 'approved' && w.invoice.paid ? ' and paid.' : '.'}{w.invoice.due_date && !w.invoice.paid && w.invoice.status !== 'declined' ? ` Due ${formatLocalDate(w.invoice.due_date, 'MMM d, yyyy')}.` : ''}{w.invoice.shared_note ? ` Note from Fairfield Response Group: ${w.invoice.shared_note}` : ''}</p>
              {live?.statement && <Button type="button" variant="outline" className="min-h-11" data-testid="statement-download" onClick={() => void download()}><Download className="mr-1 h-4 w-4" aria-hidden />Download statement</Button>}
            </div>
          )}
          <HoursQuestion taskOrderId={taskOrderId} weekStart={w.week_start} lines={w.lines.filter((l) => l.hours > 0 || l.pending_hours > 0)} />
        </>}
        {!!invoices.data?.length && (
          <div className="space-y-1"><h3 className="text-sm font-medium">Statements for this task order</h3>
            <ul className="divide-y rounded-md border" data-testid="agency-invoices">{invoices.data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <button type="button" className="min-h-10 text-left text-primary underline-offset-4 hover:underline" onClick={() => setWeek(i.week_start!)}>View statement · {weekRangeUS(i.week_start!)}{i.number ? ` · ${i.number}` : ''}</button>
                <span>{money(i.total)} · {INVOICE_LABEL[i.status]}{i.status === 'approved' && i.paid ? ', paid' : ''}</span>
              </li>
            ))}</ul></div>
        )}
      </CardContent>
    </Card>
  );
}
