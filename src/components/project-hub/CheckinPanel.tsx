import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, ChevronDown, Loader2, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useUserRole } from '@/hooks/useUserRole';
import { CHECKIN_LABEL, canApprove } from '@/lib/checkin';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { clockLabel } from '../../../supabase/functions/_shared/arrival';

// Site roster: first-day check-in. Off until a manager switches it on for the site. Shows who is Booked, Checked in,
// Can't make it or Unassigned (no check-in), with "Confirmed by phone" and "Approve" (puts the person back on the roster;
// 2 hours, or any time once they asked to be put back). The approval text is a staff choice in the confirm box.
type Row = {
  id: string; personnel_id: string; status: string; start_at: string; deadline_at: string; late_add: boolean;
  on_my_way_at: string | null; eta_minutes: number | null; call_list_at: string | null; unassigned_at: string | null; reinstate_requested_at: string | null; checked_in_via: string | null;
  personnel: { first_name: string | null; last_name: string | null } | null;
};
type Settings = { checkin_enabled: boolean; checkin_open_hours: number; checkin_remind_hours: number; checkin_final_hours: number; checkin_deadline_hours: number; standby_auto_offer: boolean; leave_by_quiet_text: boolean; timezone: string | null; mobe_date: string | null };
type ApprovePreview = { name: string; language: 'en' | 'es'; allowed: boolean; problem: string | null; text: string; can_text: boolean; no_text_reason: string | null; quiet: boolean; send_at: string | null; zone: string };
type ApproveResult = { approved: boolean; problem?: string; text?: 'none' | 'sent' | 'failed' | 'skipped' | 'scheduled'; reason?: string; send_at?: string; zone?: string };
const HOURS = [['checkin_open_hours', 'Opens'], ['checkin_remind_hours', 'Reminder'], ['checkin_final_hours', 'Final warning'], ['checkin_deadline_hours', 'Deadline']] as const;
const tone: Record<string, string> = { booked: '', checked_in: 'text-success border-success/40', cant_make_it: 'text-destructive border-destructive/40', unassigned_no_checkin: 'text-destructive border-destructive/40', kept: 'text-success border-success/40' };

export type CheckinRow = Row;
const personName = (r: Row) => [r.personnel?.first_name, r.personnel?.last_name].filter(Boolean).join(' ') || 'Unnamed';

/** First-day check-ins for a site (last 3 days on), shared by the check-in panel and the roster table. */
export function useCheckinRows(locationId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['checkin-rows', locationId], enabled: enabled && !!locationId, refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('assignment_checkins')
        .select('id,personnel_id,status,start_at,deadline_at,late_add,on_my_way_at,eta_minutes,call_list_at,unassigned_at,reinstate_requested_at,checked_in_via,personnel:personnel_id(first_name,last_name)')
        .eq('location_id', locationId).neq('status', 'cancelled').gte('start_at', new Date(Date.now() - 3 * 86400_000).toISOString()).order('start_at').limit(500);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
}

/** Approve: the confirm box shows the exact text first; nothing is sent until staff press a button. */
export function CheckinApproveDialog({ row: approving, zone, onClose, onChanged }: { row: Row | null; zone: string; onClose: () => void; onChanged: () => void }) {
  const [outcome, setOutcome] = useState<ApproveResult | null>(null);
  const approveCall = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('send-site-assignment-sms', { body: { action: 'checkin_approve', checkin_id: approving!.id, ...body } });
    if (error) { let msg = 'Could not reach the server. Nothing was changed.'; try { msg = (await (error as any).context?.json?.())?.error ?? msg; } catch { /* keep */ } throw new Error(msg); }
    return data;
  };
  const preview = useQuery({ queryKey: ['checkin-approve-preview', approving?.id], enabled: !!approving, retry: false, staleTime: 0, gcTime: 0, queryFn: () => approveCall({ mode: 'preview' }) as Promise<ApprovePreview> });
  const approve = useMutation({
    mutationFn: (text: boolean) => approveCall({ mode: 'approve', text }) as Promise<ApproveResult>,
    onSuccess: (r) => { setOutcome(r); onChanged(); if (r.approved && (r.text === 'none' || r.text === 'sent')) { toast.success(r.text === 'sent' ? 'Approved and texted' : 'Approved'); onClose(); } },
    onError: (e: Error) => { setOutcome({ approved: false, problem: e.message }); onChanged(); },
  });
  const closeApprove = () => { if (approve.isPending) return; onClose(); };
  return (
    <Dialog open={!!approving} onOpenChange={(o) => { if (!o) closeApprove(); }}>
      <DialogContent className="max-w-md" data-testid="checkin-approve-dialog">
        <DialogHeader>
          <DialogTitle>Approve {approving ? personName(approving) : ''}</DialogTitle>
          <DialogDescription>Puts them back on this site's roster as checked in. The text below goes out only if you choose it.</DialogDescription>
        </DialogHeader>
        {preview.isLoading ? <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>
          : preview.isError || !preview.data ? <p role="alert" className="text-sm font-medium text-destructive">{(preview.error as Error)?.message || 'Could not load the preview.'}</p>
          : outcome?.approved ? <div role="status" className="space-y-1 rounded-md border border-success/40 bg-success/10 p-3 text-sm" data-testid="checkin-approve-outcome">
              <p className="font-medium">Approved. They are back on the roster.</p>
              <p>{outcome.text === 'scheduled' ? `The text will go out at ${new Intl.DateTimeFormat('en-US', { timeZone: outcome.zone || zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(outcome.send_at!))}.`
                : outcome.text === 'skipped' ? `No text was sent: ${outcome.reason}` : outcome.text === 'failed' ? `The text was not sent: ${outcome.reason} Call or text them from the roster.` : outcome.text === 'sent' ? 'The text was sent.' : 'No text was sent.'}</p>
            </div>
          : <div className="space-y-3">
              {!preview.data.allowed && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium">{preview.data.problem}</p>}
              {outcome && !outcome.approved && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium">{outcome.problem}</p>}
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Text to {preview.data.name} ({preview.data.language === 'es' ? 'Spanish' : 'English'})</p>
                <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 text-sm" data-testid="checkin-approve-text">{preview.data.text}</p>
              </div>
              {!preview.data.can_text ? <p className="text-sm font-medium text-warning" data-testid="checkin-approve-notext">{preview.data.no_text_reason}</p>
                : preview.data.quiet ? <p className="text-sm text-muted-foreground">It is between 9 PM and 7 AM at the site, so the text waits until 7 AM.</p> : null}
            </div>}
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          {outcome?.approved || !preview.data?.allowed ? <Button variant="outline" className="min-h-11 w-full" onClick={closeApprove}>Close</Button> : <>
            {preview.data.can_text && <Button className="min-h-11 w-full" disabled={approve.isPending} onClick={() => approve.mutate(true)} data-testid="checkin-approve-text-btn">
              {approve.isPending && approve.variables === true && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{preview.data.quiet ? 'Approve and send at 7 AM' : 'Approve and text'}</Button>}
            <Button variant={preview.data.can_text ? 'outline' : 'default'} className="min-h-11 w-full" disabled={approve.isPending} onClick={() => approve.mutate(false)} data-testid="checkin-approve-notext-btn">
              {approve.isPending && approve.variables === false && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Approve without text</Button>
            <Button variant="ghost" className="min-h-11 w-full" disabled={approve.isPending} onClick={closeApprove}>Cancel</Button>
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CheckinPanel({ locationId }: { locationId: string }) {
  const { isAdmin, isManager } = useUserRole();
  const canManage = isAdmin || isManager;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const settings = useQuery({
    queryKey: ['checkin-settings', locationId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('project_locations').select('checkin_enabled,checkin_open_hours,checkin_remind_hours,checkin_final_hours,checkin_deadline_hours,standby_auto_offer,leave_by_quiet_text,timezone,mobe_date').eq('id', locationId).single();
      if (error) throw error;
      return data as Settings;
    },
  });
  const rows = useCheckinRows(locationId, !!settings.data?.checkin_enabled);
  // Who switched quiet-hours texting on or off, for the site and for single people (admins and managers only).
  const quietLog = useQuery({
    queryKey: ['quiet-text-log', locationId], enabled: canManage && !!settings.data?.checkin_enabled && open,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('quiet_text_switch_log').select('id,scope,enabled,changed_by_name,changed_at,personnel:personnel_id(first_name,last_name)').eq('location_id', locationId).order('changed_at', { ascending: false }).limit(8);
      if (error) throw error;
      return (data ?? []) as { id: string; scope: 'site' | 'person'; enabled: boolean; changed_by_name: string | null; changed_at: string; personnel: { first_name: string | null; last_name: string | null } | null }[];
    },
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['quiet-text-log', locationId] }); void qc.invalidateQueries({ queryKey: ['checkin-on', locationId] }); void qc.invalidateQueries({ queryKey: ['checkin-settings', locationId] }); void qc.invalidateQueries({ queryKey: ['checkin-rows', locationId] }); void qc.invalidateQueries({ queryKey: ['location-assignments'] }); void qc.invalidateQueries({ queryKey: ['location-staffing'] }); };
  const save = useMutation({
    mutationFn: async (patch: Partial<Settings>) => { const { error } = await (supabase as any).from('project_locations').update(patch).eq('id', locationId); if (error) throw error; },
    onSuccess: refresh, onError: (e: Error) => toast.error(e.message.includes('checkin_hours') ? 'Hours must go down in order: opens, reminder, final warning, deadline.' : 'Could not save the check-in settings'),
  });
  const act = useMutation({
    mutationFn: async ({ fn, id }: { fn: 'checkin_confirm_by_phone'; id: string }) => {
      const { data, error } = await (supabase as any).rpc(fn, { p_checkin: id });
      if (error) throw error;
      if (!data?.ok) throw new Error('This check-in changed. Refresh and try again.');
      return fn;
    },
    onSuccess: () => { toast.success('Marked as confirmed by phone'); refresh(); },
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });
  const [approving, setApproving] = useState<Row | null>(null);
  if (!settings.data) return null;
  const s = settings.data, list = rows.data ?? [], zone = s.timezone || 'America/Chicago';
  const count = (st: string[]) => list.filter(r => st.includes(r.status)).length;
  const fmt = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' }).format(new Date(iso)).replace(/(\d\d):(\d\d)/, '$1$2');
  const fmtLog = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  const name = (r: Row) => [r.personnel?.first_name, r.personnel?.last_name].filter(Boolean).join(' ') || 'Unnamed';
  return <section aria-label="First-day check-in" className="rounded-lg border mb-4">
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="w-full min-h-12 flex items-center gap-3 px-3 py-2 text-left">
      <CalendarCheck className="h-4 w-4 shrink-0 text-primary" />
      <span className="flex-1 min-w-0 text-sm"><span className="font-semibold">First-day check-in</span>
        <span className="block text-xs text-muted-foreground">{s.checkin_enabled ? `${count(['checked_in', 'kept'])} checked in · ${count(['booked'])} booked · ${count(['cant_make_it'])} can't make it · ${count(['unassigned_no_checkin'])} unassigned (no check-in)` : 'Off for this site'}</span></span>
      <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div className="border-t px-3 py-3 space-y-4">
      <div className="flex items-start gap-3">
        <Switch id="checkin-on" checked={s.checkin_enabled} disabled={!canManage || save.isPending} onCheckedChange={v => save.mutate({ checkin_enabled: v })} />
        <Label htmlFor="checkin-on" className="text-sm leading-snug">Ask each person to check in before their first day
          <span className="block text-xs font-normal text-muted-foreground">People who don't check in by the deadline are unassigned from the project, but only if a text or email to them was confirmed delivered. Office staff on the roster are never asked.{!s.mobe_date ? ' This site has no start date yet, so nothing is sent until one is set.' : ''}</span></Label>
      </div>
      {s.checkin_enabled && <>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {HOURS.map(([k, label]) => <div key={k} className="space-y-1"><Label htmlFor={k} className="text-xs">{label} (hours before)</Label>
            <Input id={k} type="number" inputMode="numeric" min={1} max={168} className="h-10" defaultValue={s[k]} disabled={!canManage} key={`${k}-${s[k]}`}
              onBlur={e => { const n = Math.round(Number(e.target.value)); if (Number.isFinite(n) && n !== s[k]) save.mutate({ [k]: n } as Partial<Settings>); }} /></div>)}
        </div>
        <div className="flex items-start gap-3">
          <Switch id="quiet-text-on" checked={s.leave_by_quiet_text} disabled={!canManage || save.isPending} onCheckedChange={v => save.mutate({ leave_by_quiet_text: v })} />
          <Label htmlFor="quiet-text-on" className="text-sm leading-snug">Allow leave-by text during quiet hours
            <span className="block text-xs font-normal text-muted-foreground">{s.leave_by_quiet_text
              ? "On: the leave-by text may go out between 9 PM and 7 AM, only to people who pressed \"I'm coming\", only within 3 hours before their report time and never before 4 AM site time. Still one reminder per shift."
              : 'Off: between 9 PM and 7 AM the text is held and the reminder goes by email. One person can be allowed from their roster row.'}</span></Label>
        </div>
        {canManage && !!quietLog.data?.length && <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer min-h-8 flex items-center">Quiet-hours text changes ({quietLog.data.length === 8 ? 'last 8' : quietLog.data.length})</summary>
          <ul className="mt-1 space-y-1">{quietLog.data.map(e => <li key={e.id}>{fmtLog(e.changed_at)} · {e.changed_by_name || 'System'} turned it {e.enabled ? 'on' : 'off'} for {e.scope === 'site' ? 'the site' : ([e.personnel?.first_name, e.personnel?.last_name].filter(Boolean).join(' ') || 'one person')}</li>)}</ul>
        </details>}
        {rows.isLoading ? <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>
          : !list.length ? <p className="text-sm text-muted-foreground">No one is in a check-in window yet. Check-ins appear once people are booked and the site has a start date.</p>
          : <ul className="divide-y rounded-md border">
            {list.map(r => <li key={r.id} className="px-3 py-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/personnel/${r.personnel_id}`} className="text-sm font-medium hover:underline break-words">{name(r)}</Link>
                <Badge variant="outline" className={tone[r.status] ?? ''}>{CHECKIN_LABEL[r.status] ?? r.status}{r.checked_in_via === 'phone' ? ' · by phone' : ''}</Badge>
                {r.late_add && <Badge variant="outline">Last-minute add</Badge>}
                {r.status === 'booked' && r.call_list_at && <Badge variant="outline" className="text-warning border-warning/40"><Phone className="h-3 w-3 mr-1" />Call list</Badge>}
                
                {r.on_my_way_at && <Badge variant="outline" className="text-success border-success/40">On my way{r.eta_minutes != null ? ` · ETA ${clockLabel(Date.parse(r.on_my_way_at) + r.eta_minutes * 60_000, zone)}` : ''}</Badge>}
                {r.reinstate_requested_at && r.status === 'unassigned_no_checkin' && <Badge variant="outline" className="text-warning border-warning/40">Wants back in</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">Starts {fmt(r.start_at)}{r.status === 'booked' ? ` · check in by ${fmt(r.deadline_at)}` : ''}</p>
              {canManage && r.status === 'booked' && <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ fn: 'checkin_confirm_by_phone', id: r.id })}>Confirmed by phone</Button>}
              {canManage && r.status === 'unassigned_no_checkin' && (canApprove({ unassignedAt: r.unassigned_at ? Date.parse(r.unassigned_at) : null, requestedBack: !!r.reinstate_requested_at }, Date.now())
                ? <Button size="sm" className="min-h-10" onClick={() => setApproving(r)} data-testid="checkin-approve">Approve</Button>
                : <p className="text-xs text-muted-foreground">The 2 hours to approve have passed and they did not ask to be put back; assign them again from the roster if needed.</p>)}
            </li>)}
          </ul>}
      </>}
    </div>}
    <CheckinApproveDialog key={approving?.id ?? 'none'} row={approving} zone={zone} onClose={() => setApproving(null)} onChanged={refresh} />
  </section>;
}
