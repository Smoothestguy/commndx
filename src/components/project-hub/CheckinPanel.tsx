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
import { CHECKIN_LABEL, canKeepAnyway } from '@/lib/checkin';
import { clockLabel } from '../../../supabase/functions/_shared/arrival';

// Site roster: first-day check-in. Off until a manager switches it on for the site. Shows who is Booked, Checked in,
// Can't make it or Unassigned (no check-in), with "Confirmed by phone" and a 2-hour "Keep anyway".
type Row = {
  id: string; personnel_id: string; status: string; start_at: string; deadline_at: string; late_add: boolean; needs_ride: boolean | null; needs_lodging: boolean | null;
  on_my_way_at: string | null; eta_minutes: number | null; call_list_at: string | null; unassigned_at: string | null; reinstate_requested_at: string | null; checked_in_via: string | null;
  personnel: { first_name: string | null; last_name: string | null } | null;
};
type Settings = { checkin_enabled: boolean; checkin_open_hours: number; checkin_remind_hours: number; checkin_final_hours: number; checkin_deadline_hours: number; standby_auto_offer: boolean; leave_by_quiet_text: boolean; timezone: string | null; mobe_date: string | null };
const HOURS = [['checkin_open_hours', 'Opens'], ['checkin_remind_hours', 'Reminder'], ['checkin_final_hours', 'Final warning'], ['checkin_deadline_hours', 'Deadline']] as const;
const tone: Record<string, string> = { booked: '', checked_in: 'text-success border-success/40', cant_make_it: 'text-destructive border-destructive/40', unassigned_no_checkin: 'text-destructive border-destructive/40', kept: 'text-success border-success/40' };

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
  const rows = useQuery({
    queryKey: ['checkin-rows', locationId], enabled: !!settings.data?.checkin_enabled, refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('assignment_checkins')
        .select('id,personnel_id,status,start_at,deadline_at,late_add,needs_ride,needs_lodging,on_my_way_at,eta_minutes,call_list_at,unassigned_at,reinstate_requested_at,checked_in_via,personnel:personnel_id(first_name,last_name)')
        .eq('location_id', locationId).neq('status', 'cancelled').gte('start_at', new Date(Date.now() - 3 * 86400_000).toISOString()).order('start_at').limit(500);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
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
    mutationFn: async ({ fn, id }: { fn: 'checkin_keep_anyway' | 'checkin_confirm_by_phone'; id: string }) => {
      const { data, error } = await (supabase as any).rpc(fn, { p_checkin: id });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.reason === 'too_late' ? 'The 2 hours to keep this person have passed. Assign them again from the roster.' : 'This check-in changed. Refresh and try again.');
      return fn;
    },
    onSuccess: (fn) => { toast.success(fn === 'checkin_keep_anyway' ? 'Kept on the roster' : 'Marked as confirmed by phone'); refresh(); },
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });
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
                {r.needs_ride && <Badge variant="outline">Needs ride</Badge>}{r.needs_lodging && <Badge variant="outline">Needs lodging</Badge>}
                {r.on_my_way_at && <Badge variant="outline" className="text-success border-success/40">On my way{r.eta_minutes != null ? ` · ETA ${clockLabel(Date.parse(r.on_my_way_at) + r.eta_minutes * 60_000, zone)}` : ''}</Badge>}
                {r.reinstate_requested_at && r.status === 'unassigned_no_checkin' && <Badge variant="outline" className="text-warning border-warning/40">Wants back in</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">Starts {fmt(r.start_at)}{r.status === 'booked' ? ` · check in by ${fmt(r.deadline_at)}` : ''}</p>
              {canManage && r.status === 'booked' && <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ fn: 'checkin_confirm_by_phone', id: r.id })}>Confirmed by phone</Button>}
              {canManage && r.status === 'unassigned_no_checkin' && (canKeepAnyway(r.unassigned_at ? Date.parse(r.unassigned_at) : null, Date.now())
                ? <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ fn: 'checkin_keep_anyway', id: r.id })}>Keep anyway</Button>
                : <p className="text-xs text-muted-foreground">The 2 hours to keep them have passed; assign them again from the roster if needed.</p>)}
            </li>)}
          </ul>}
      </>}
    </div>}
  </section>;
}
