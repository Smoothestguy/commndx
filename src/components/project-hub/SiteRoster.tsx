import { AgencyBadge } from '@/components/personnel/AgencyBadge';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BellRing, Check, ChevronDown, ChevronRight, Link2, Loader2, MessageSquare, MoreHorizontal, Send, UserCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useMessageDrawer } from '@/contexts/MessageDrawerContext';
import { EnhancedDataTable, type EnhancedColumn } from '@/components/shared/EnhancedDataTable';
import { SecureAvatar } from '@/components/ui/secure-avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Time24Input } from '@/components/ui/time24-input';
import { useIsMobile } from '@/hooks/use-mobile';
import { useSessionState } from '@/hooks/useSessionState';
import { useTransientSelection } from '@/hooks/useTransientSelection';
import { useSiteRoster, type RosterRow } from '@/hooks/useSiteRoster';
import { type LocationAssignment, useChangeAssignmentRole, useEndAssignment, useResolvePending, useSetMission, useSetShift, useUnassignPersonnel } from '@/integrations/supabase/hooks/useLocationStaffing';
import { useSetStatus } from '@/integrations/supabase/hooks/usePersonnelStatus';
import { usePersonKinds, matchesAgency } from '@/lib/personKind';
import { CREW_LABEL, CREW_SHORT, shiftLabel, type ShiftKey } from '@/lib/shiftCrew';
import { ROSTER_STATUS_LABEL, ROSTER_STATUS_ORDER, matchesRosterFilter, phoneLast4, rosterCounts, type RosterFilter, type RosterStatus } from '@/lib/rosterTable';
import { CHECKIN_LABEL, canApprove } from '@/lib/checkin';
import { isHHmm } from '@/lib/assignmentRoles';
import { locationTimeIso } from '@/lib/manualTime';
import { localDay, localTime, midnight, nextDay } from '@/lib/signinSheets';
import { cn } from '@/lib/utils';
import { SizeSummary } from '@/components/personnel/SizeSummary';
import { PersonnelBulkActions } from '@/components/personnel/PersonnelBulkActions';
import { LogTimeDialog } from '@/components/personnel/lifecycle/LogTimeDialog';
import { AddExpenseDialog } from '@/components/personnel/lifecycle/AddExpenseDialog';
import { EditStayTimesDialog } from '@/components/personnel/lifecycle/EditStayTimesDialog';
import { SendNextStepDialog } from '@/components/staffing/SendNextStepDialog';
import { SendSiteTextDialog } from './SendSiteTextDialog';
import { CheckinApproveDialog } from './CheckinPanel';
import { QuietTextMenuItem } from './QuietTextMenuItem';
import { RoleSelect } from './RoleSelect';
import { copyOnboardingLink } from './LocationRosterBoard';
import { TimeCell } from './TimeCell';
import { useDayResolutions } from './DayConfirmationList';
import { useDayActions } from '@/hooks/useDayActions';
import { displayClock } from '@/lib/manualTime';
import { TODAY_MARK_LABEL, skipReason, splitForToday, todayActions, type BulkToday, type TodayFacts } from '@/lib/rosterToday';
import type { Resolution } from '@/lib/dayStatus';

type GroupKey = 'none' | 'shift' | 'status' | 'role' | 'agency';
const GROUPS: [GroupKey, string][] = [['none', 'None'], ['shift', 'Shift'], ['status', 'Status'], ['role', 'Role'], ['agency', 'Subcontractor']];
const NARROW = '(max-width: 1439px)';
const watchNarrow = (cb: () => void) => { const m = window.matchMedia(NARROW); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
const PILL = 'inline-flex h-5 max-w-full items-center rounded-full border px-2 text-[11px] font-medium leading-none whitespace-nowrap';
const STATUS_TONE: Record<RosterStatus, string> = {
  on_site: 'border-success/60 bg-success/10 text-success', checked_in: 'border-info/60 text-info', booked: 'border-border text-foreground',
  pending: 'border-warning/60 text-warning', cant_make_it: 'border-destructive/60 text-destructive', unassigned: 'border-border text-muted-foreground',
};
const TEXT_TONE: Record<string, string> = { Confirmed: 'text-success', Opened: 'text-info', Delivered: 'text-foreground', Sent: 'text-muted-foreground', Failed: 'text-destructive' };
const TEXT_KIND: Record<string, string> = { next_step_onboarding: 'Onboarding text', next_step_arrival: 'Assignment text', checkin_open: 'Check-in text', checkin_approved: 'Approval text', unassigned: 'Unassigned text' };

/**
 * A site's roster as one dense table: one row per person, summary chips that filter, grouping, a details panel and
 * a bulk bar. Everything a row can do lives in its ⋯ menu, today's day actions included (mark on site, day off, at
 * other site, no-show, signature link, today's times): they go through `useDayActions`, the same code the day list
 * below the table uses. Changing a shift, position, status or day mark here sends no text; the text actions only
 * send when staff press them.
 */
export function SiteRoster({ locationId, projectId, locationName, timezone, mobeDate, canWrite, toolbar, attention, agencyFilter = 'all', reqRoles = [], onUnassigned }: {
  locationId: string; projectId?: string; locationName?: string; timezone?: string | null; mobeDate?: string | null; canWrite: boolean;
  /** Extra controls in the table toolbar (Add, join requests). */ toolbar?: ReactNode;
  /** Extra entries under "Needs attention". */ attention?: ReactNode;
  agencyFilter?: string; reqRoles?: string[]; onUnassigned?: (a: LocationAssignment) => void;
}) {
  const mobile = useIsMobile();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { openConversationWith } = useMessageDrawer();
  const narrow = useSyncExternalStore(watchNarrow, () => window.matchMedia(NARROW).matches, () => false);
  const { rows: all, tz, today, shifts, checkinOn, isLoading, isError, refetchToday } = useSiteRoster({ locationId, projectId, timezone, mobeDate, canWrite });
  const kinds = usePersonKinds().data;
  const rows = useMemo(() => all.filter(r => matchesAgency(r.id, agencyFilter, kinds)), [all, agencyFilter, kinds]);
  const counts = useMemo(() => rosterCounts(rows), [rows]);
  const [filter, setFilter] = useSessionState<RosterFilter | null>(`site-roster:${locationId}:filter`, null);
  const groupKey = `site-roster:group:${user?.id ?? 'anon'}`;
  const [group, setGroupState] = useState<GroupKey>(() => { try { const v = localStorage.getItem(groupKey) as GroupKey | null; return v && GROUPS.some(g => g[0] === v) ? v : 'none'; } catch { return 'none'; } });
  const setGroup = (g: GroupKey) => { setGroupState(g); try { localStorage.setItem(groupKey, g); } catch { /* storage unavailable */ } };
  const [selected, setSelected] = useTransientSelection<string[]>(`site-roster:${locationId}:selection`, []);
  const sel = new Set(selected);
  const data = useMemo(() => (filter ? rows.filter(r => matchesRosterFilter(r, filter)) : rows), [rows, filter]);
  const picked = rows.filter(r => sel.has(r.id));
  const pickedActive = picked.filter(r => r.assignment && !r.demobilized);

  const setShift = useSetShift(), changeRole = useChangeAssignmentRole(), setMission = useSetMission(), endAssignment = useEndAssignment(), setStatus = useSetStatus(), unassign = useUnassignPersonnel(), resolve = useResolvePending();
  const [detail, setDetailId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'details' | 'today'>('details');
  const setDetail = (id: string | null) => { setDetailTab('details'); setDetailId(id); };
  const openToday = (id: string) => { setDetailTab('today'); setDetailId(id); };
  // Today's day actions: same records and rules as the day list below the table.
  const dayMarks = useDayResolutions(locationId, today);
  const markOf = (id: string) => dayMarks.data?.find(m => m.personnel_id === id) ?? null;
  const dayActions = useDayActions({ projectId, locationId, tz, day: today, onChanged: () => refetchToday() });
  const todayStays = (r: RosterRow) => r.stays.filter(s => s.id && localDay(s.in_at, tz) === today);
  const factsOf = (r: RosterRow): TodayFacts => ({ onRoster: !!r.assignment && !r.demobilized, hasStay: todayStays(r).length > 0, mark: markOf(r.id)?.reason ?? null });
  const shiftKind = (r: RosterRow) => (r.crew === 'night' ? 'night' as const : 'day' as const);
  const markOnSite = (list: RosterRow[]) => dayActions.markOnSite(list.map(r => ({ id: r.id, name: r.name, shift: shiftKind(r) })));
  const setMark = async (list: RosterRow[], reason: Resolution) => { if (await dayActions.setMark(list.map(r => r.id), reason)) toast.success(`${list.length === 1 ? list[0].name : `${list.length} people`} marked ${TODAY_MARK_LABEL[reason].toLowerCase()} for today. No text was sent.`); };
  const clearMark = async (r: RosterRow) => { const m = markOf(r.id); if (m && await dayActions.clearMark(m.id)) toast.success(`Cleared “${TODAY_MARK_LABEL[m.reason]}” for ${r.name}`); };
  const bulkToday = async (action: BulkToday, clear: () => void) => {
    const { ok, skipped } = splitForToday(picked.map(r => ({ r, ...factsOf(r) })), action);
    const left = skipped.length ? `Not changed: ${skipped.map(x => `${x.r.name} (${skipReason(x, action)})`).join(', ')}` : '';
    if (!ok.length) { toast.info(left || 'Nobody selected can be changed.'); return; }
    if (action === 'on_site') await markOnSite(ok.map(x => x.r)); else await setMark(ok.map(x => x.r), action);
    if (left) toast.warning(left);
    clear();
  };
  const [textIds, setTextIds] = useState<string[] | null>(null);
  const [stepIds, setStepIds] = useState<string[] | null>(null);
  const [logFor, setLogFor] = useState<RosterRow | null>(null);
  const [expenseFor, setExpenseFor] = useState<string>();
  const [editStays, setEditStays] = useState<RosterRow | null>(null);
  const [approving, setApproving] = useState<RosterRow | null>(null);
  const [roleDlg, setRoleDlg] = useState<{ a: LocationAssignment; role: string | null; date: string; time: string } | null>(null);
  const [missionDlg, setMissionDlg] = useState<{ a: LocationAssignment; note: string } | null>(null);
  const [endDlg, setEndDlg] = useState<{ list: LocationAssignment[]; names: string; date: string; demob: boolean } | null>(null);
  const refreshCheckin = () => { for (const k of ['checkin-rows', 'arrival-rows']) void qc.invalidateQueries({ queryKey: [k, locationId] }); void qc.invalidateQueries({ queryKey: ['location-assignments'] }); void qc.invalidateQueries({ queryKey: ['location-staffing'] }); };
  const byPhone = useMutation({
    mutationFn: async (id: string) => { const { data, error } = await (supabase as any).rpc('checkin_confirm_by_phone', { p_checkin: id }); if (error) throw error; if (!data?.ok) throw new Error('This check-in changed. Refresh and try again.'); },
    onSuccess: () => { toast.success('Marked as confirmed by phone'); refreshCheckin(); }, onError: (e: Error) => { toast.error(e.message); refreshCheckin(); },
  });
  const reviewArrival = useMutation({
    mutationFn: async (id: string) => { const { data: u } = await supabase.auth.getUser(); const { error } = await (supabase as any).from('assignment_arrivals').update({ needs_review: false, reviewed_at: new Date().toISOString(), reviewed_by: u.user?.id ?? null }).eq('id', id); if (error) throw error; },
    onSuccess: () => { toast.success('Marked as reviewed'); refreshCheckin(); }, onError: () => toast.error('Could not save the review'),
  });
  const runEnd = async () => {
    if (!endDlg || !/^\d{4}-\d{2}-\d{2}$/.test(endDlg.date)) return;
    const endAt = new Date(midnight(nextDay(endDlg.date), tz)).toISOString();
    try {
      if (endDlg.demob && projectId) await setStatus.mutateAsync({ personnelIds: endDlg.list.map(a => a.personnel_id), status: 'demobilized', project_id: projectId, note: `Unassigned from project from site roster · last day ${endDlg.date}` });
      for (const a of endDlg.list) await endAssignment.mutateAsync({ id: a.id, location_id: locationId, endAt });
      setEndDlg(null); setSelected([]);
    } catch { /* the hooks show the reason */ }
  };
  const message = (r: RosterRow) => void openConversationWith({ participantType: 'personnel', participantId: r.id, participantName: r.name, participantPhone: r.phone });
  const saveShift = (ids: string[], shift: ShiftKey, done?: () => void) => setShift.mutate({ location_id: locationId, ids, shift }, { onSuccess: done });

  const mil = (iso: string | null | undefined) => (iso ? localTime(iso, tz).replace(':', '') : '');
  const md = (iso: string) => { const d = localDay(iso, tz); return `${d.slice(5, 7)}/${d.slice(8, 10)}`; };
  const stamp = (iso: string | null | undefined) => (iso ? `${localDay(iso, tz) === today ? '' : `${md(iso)} `}${mil(iso)}` : '');
  const todayText = (r: RosterRow) => r.stays.length ? `In ${mil(r.stays[0].in_at)}${r.stays.at(-1)?.out_at ? ` · out ${mil(r.stays.at(-1)!.out_at)}` : ''} · ${r.hours.toFixed(1)}h${r.lateMinutes ? ` · late ${r.lateMinutes}m` : ''}`
    : r.arrival?.arrived_at ? `Arrived ${mil(r.arrival.arrived_at)}${r.arrivalKey === 'arrived_off_site' ? ' (off site: review)' : ''}` : markOf(r.id) ? TODAY_MARK_LABEL[markOf(r.id)!.reason] : r.arrivalKey && r.arrivalKey !== 'not_started' ? r.arrivalLabel.replace(/^Running late/, 'Late') : r.notArrived ? 'Not arrived' : '';
  // Today shows the time, earlier days the date; the full date and time are in the tooltip and the details panel.
  const textText = (r: RosterRow) => (r.text ? `${r.text.label} ${stamp(r.text.at)}` : '');
  const textShort = (r: RosterRow) => (r.text ? `${r.text.label} ${localDay(r.text.at, tz) === today ? mil(r.text.at) : md(r.text.at)}` : '');
  const reportText = (r: RosterRow) => (r.reportAt ? `${md(r.reportAt)} ${mil(r.reportAt)}` : '');
  const dayOption = shifts.find(s => s.key === 'day'), nightOption = shifts.find(s => s.key === 'night');

  const ShiftCell = ({ r }: { r: RosterRow }) => {
    const a = r.assignment;
    if (!a || r.demobilized) return <span className="text-muted-foreground">—</span>;
    if (!canWrite) return <span className={cn(PILL, r.crew === 'unset' && 'border-warning/60 text-warning')} data-testid="shift-readonly">{CREW_SHORT[r.crew]}</span>;
    return <span role="group" aria-label={`Shift for ${r.name}`} className={cn('inline-flex h-6 overflow-hidden rounded-md border', r.crew === 'unset' && 'border-warning/60')}>
      {shifts.map(s => <button key={s.key} type="button" aria-pressed={r.crew === s.key} disabled={setShift.isPending} title={shiftLabel(s)} onClick={e => { e.stopPropagation(); if (r.crew !== s.key) saveShift([a.id], s.key); }}
        className={cn('px-1.5 text-[11px] font-medium leading-none transition-colors', r.crew === s.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>{s.key === 'day' ? 'Day' : 'Night'}</button>)}
    </span>;
  };
  const StatusCell = ({ r }: { r: RosterRow }) => <span className={cn(PILL, STATUS_TONE[r.status])} data-testid="roster-status" title={`${ROSTER_STATUS_LABEL[r.status]}${r.checkin ? ` · check-in: ${CHECKIN_LABEL[r.checkin] ?? r.checkin}` : ''}`}><span className="truncate">{ROSTER_STATUS_LABEL[r.status]}</span></span>;
  const TodayCell = ({ r }: { r: RosterRow }) => {
    const t = todayText(r);
    if (!t) return <span className="text-muted-foreground">—</span>;
    const mark = !r.stays.length && !r.arrival?.arrived_at ? markOf(r.id)?.reason : null;
    if (mark) return <span className={cn(PILL, mark === 'no_show' ? 'border-destructive/60 text-destructive' : 'border-border text-muted-foreground')} data-testid="today-mark">{TODAY_MARK_LABEL[mark]}</span>;
    const warn = r.late || r.arrivalKey === 'not_left' || r.notArrived;
    return r.stays.length ? <span className="tabular-nums">In {mil(r.stays[0].in_at)} · {r.hours.toFixed(1)}h{r.lateMinutes > 0 && <span className={cn(PILL, 'ml-1 border-destructive/60 text-destructive')}>Late {r.lateMinutes}m</span>}</span>
      : <span className={cn(warn ? cn(PILL, r.late ? 'border-destructive/60 text-destructive' : 'border-warning/60 text-warning') : 'tabular-nums', r.arrival?.arrived_at && !warn && 'text-success')}>{t}</span>;
  };

  const menu = (r: RosterRow) => {
    const a = r.assignment, ck = r.checkinRow, acts = todayActions(factsOf(r));
    return <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Actions for ${r.name}`} onClick={e => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] overflow-auto" onClick={e => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => setDetail(r.id)}>Details</DropdownMenuItem>
        <DropdownMenuItem asChild><Link to={`/personnel/${r.id}`}>Open profile</Link></DropdownMenuItem>
        {canWrite && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => message(r)}>Message from the company line</DropdownMenuItem>
          {r.onRoster && <DropdownMenuItem onSelect={() => setTextIds([r.id])}>Text site details…</DropdownMenuItem>}
          {r.onRoster && <DropdownMenuItem onSelect={() => setStepIds([r.id])}>Send next step…</DropdownMenuItem>}
          {r.pendingId && <DropdownMenuItem onSelect={() => void copyOnboardingLink(r.id, r.name)}>Copy onboarding link</DropdownMenuItem>}
          {ck?.status === 'booked' && <DropdownMenuItem disabled={byPhone.isPending} onSelect={() => byPhone.mutate(ck.id)}>Confirmed by phone</DropdownMenuItem>}
          {ck?.status === 'unassigned_no_checkin' && !r.onRoster && (canApprove({ unassignedAt: ck.unassigned_at ? Date.parse(ck.unassigned_at) : null, requestedBack: !!ck.reinstate_requested_at }, Date.now())
            ? <DropdownMenuItem onSelect={() => setApproving(r)} data-testid="roster-approve">Approve (put back on roster)…</DropdownMenuItem>
            : <DropdownMenuItem disabled>Approve: the 2 hours have passed</DropdownMenuItem>)}
          {r.arrival?.needs_review && <DropdownMenuItem disabled={reviewArrival.isPending} onSelect={() => reviewArrival.mutate(r.arrival!.id)}>Mark arrival reviewed</DropdownMenuItem>}
          {(acts.times || acts.clearMark) && <>
            <DropdownMenuSeparator /><DropdownMenuLabel className="text-xs" data-testid="menu-today">Today</DropdownMenuLabel>
            {acts.markOnSite && <DropdownMenuItem disabled={!projectId || dayActions.busy} onSelect={() => void markOnSite([r])}>Mark on site</DropdownMenuItem>}
            {acts.marks.map(m => <DropdownMenuItem key={m} className={m === 'no_show' ? 'text-destructive' : undefined} onSelect={() => void setMark([r], m)}>{TODAY_MARK_LABEL[m]}</DropdownMenuItem>)}
            {acts.clearMark && <DropdownMenuItem onSelect={() => void clearMark(r)}>Clear “{TODAY_MARK_LABEL[markOf(r.id)!.reason]}”</DropdownMenuItem>}
            {acts.signature && <DropdownMenuItem onSelect={() => void dayActions.sendSignatureLinks([{ id: r.id, name: r.name }])}>Send signature link</DropdownMenuItem>}
            {acts.signature && <DropdownMenuItem onSelect={() => void dayActions.copySignatureLink({ id: r.id, name: r.name })}>Copy signature link</DropdownMenuItem>}
            {acts.times && projectId && <DropdownMenuItem onSelect={() => openToday(r.id)}>Edit today's times…</DropdownMenuItem>}
            {a && projectId && <DropdownMenuItem onSelect={() => setLogFor(r)}>{r.stays.length ? 'Add another stay / log time…' : 'Set arrival / log time…'}</DropdownMenuItem>}
          </>}
          {a && !r.demobilized && <>
            <DropdownMenuSeparator /><DropdownMenuLabel className="text-xs">No text is sent for these</DropdownMenuLabel>
            {shifts.filter(s => s.key !== r.crew).map(s => <DropdownMenuItem key={s.key} onSelect={() => saveShift([a.id], s.key)}>Set shift: {shiftLabel(s)}</DropdownMenuItem>)}
            <DropdownMenuItem onSelect={() => setRoleDlg({ a, role: a.role_label, date: today, time: localTime(new Date().toISOString(), tz) })}>Change position…</DropdownMenuItem>
            {a.mission_day === today ? <DropdownMenuItem onSelect={() => setMission.mutate({ id: a.id, location_id: locationId, day: null, note: null })}>Clear off-site mission</DropdownMenuItem>
              : <DropdownMenuItem onSelect={() => setMissionDlg({ a, note: '' })}>Off-site mission today…</DropdownMenuItem>}
            <QuietTextMenuItem locationId={locationId} assignmentId={a.id} on={a.quiet_text_override} name={r.name} />
          </>}
          {(a || r.pendingId) && <DropdownMenuSeparator />}
          {a && <DropdownMenuItem onSelect={() => setExpenseFor(r.id)}>Add expense</DropdownMenuItem>}
          {r.pendingId && <>
            <DropdownMenuItem onSelect={() => { if (window.confirm(`Put ${r.name} on the roster now, before onboarding is finished? They will count as staffed and can be texted and clock in.`)) resolve.mutate({ id: r.pendingId!, location_id: locationId, action: 'activate' }); }}>Put on roster now…</DropdownMenuItem>
            <DropdownMenuItem className="text-destructive" onSelect={() => { if (window.confirm(`Remove ${r.name} from ${locationName ?? 'this site'}? Their approval and project roster entry stay.`)) resolve.mutate({ id: r.pendingId!, location_id: locationId, action: 'remove' }); }}>Remove from this site…</DropdownMenuItem>
          </>}
          {a && <>
            <DropdownMenuSeparator />
            {r.demobilized ? <DropdownMenuItem disabled={!projectId} onSelect={() => projectId && setStatus.mutate({ personnelIds: [r.id], status: 'activated', project_id: projectId, note: 'Reactivated from site roster' })}>Reactivate</DropdownMenuItem>
              : <DropdownMenuItem disabled={!projectId} onSelect={() => setEndDlg({ list: [a], names: r.name, date: today, demob: true })}>Unassign from project as of…</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => setEndDlg({ list: [a], names: r.name, date: today, demob: false })}>Remove from site as of…</DropdownMenuItem>
            <DropdownMenuItem className="text-destructive" onSelect={() => { if (!window.confirm(`Unassign ${r.name} from ${locationName ?? 'this site'} now?`)) return; unassign.mutate({ id: a.id, location_id: locationId }, { onSuccess: () => onUnassigned?.(a) }); }}>Unassign…</DropdownMenuItem>
          </>}
        </>}
      </DropdownMenuContent></DropdownMenu>;
  };

  /** Side panel "Today" tab: the same day actions as the ⋯ menu plus this person's times for today. Read-only without admin/manager rights. */
  const todayPanel = (r: RosterRow) => {
    const acts = todayActions(factsOf(r)), stays = todayStays(r), first = stays[0], last = stays.at(-1), person = { id: r.id, name: r.name }, mark = markOf(r.id);
    const clock = (iso: string | null | undefined) => (iso ? localTime(iso, tz) : '');
    const closed = stays.reduce((n, s) => n + (s.out_at ? Number(s.hours) || 0 : 0), 0);
    const earlier = r.stays.filter(s => localDay(s.in_at, tz) !== today);
    return <div className="space-y-3 text-sm" data-testid="roster-today">
      <p><span className="text-muted-foreground">Today: </span>{todayText(r) || 'Nothing yet'}</p>
      {mark && <p className="text-xs text-muted-foreground">Marked {TODAY_MARK_LABEL[mark.reason].toLowerCase()} for today. This is a note only: no hours, headcount or billing.</p>}
      {earlier.length > 0 && <p className="text-xs text-warning">Still clocked in from {md(earlier[0].in_at)} {mil(earlier[0].in_at)}. Close that stay in the day list below the table.</p>}
      {r.arrival && <p className="text-xs text-muted-foreground">Arrival: {r.arrivalLabel}{r.arrival.off_site_reason ? ` · ${r.arrival.off_site_reason}` : ''}{r.arrival.reviewed_at ? ' · reviewed' : ''}</p>}
      {!canWrite ? <>
        {stays.map((s, i) => <p key={s.id || i} className="tabular-nums">Stay {i + 1}: {mil(s.in_at)} – {s.out_at ? displayClock(s.out_at, tz, s.in_at).replace(':', '') : 'open'}</p>)}
        <p className="text-xs text-muted-foreground">Read only. Admins and managers can change today's status and times.</p>
      </> : <>
        {(acts.markOnSite || acts.marks.length > 0 || acts.clearMark || acts.signature) && <div role="group" aria-label={`Today's actions for ${r.name}`} className="flex flex-wrap gap-2">
          {acts.markOnSite && <Button size="sm" className="min-h-10" disabled={!projectId || dayActions.busy} onClick={() => void markOnSite([r])}><UserCheck className="mr-1 h-4 w-4" />Mark on site</Button>}
          {acts.marks.map(m => <Button key={m} size="sm" variant="outline" className={cn('min-h-10', m === 'no_show' && 'text-destructive')} disabled={dayActions.busy} onClick={() => void setMark([r], m)}>{TODAY_MARK_LABEL[m]}</Button>)}
          {acts.clearMark && mark && <Button size="sm" variant="ghost" className="min-h-10" onClick={() => void clearMark(r)}>Clear “{TODAY_MARK_LABEL[mark.reason]}”</Button>}
          {acts.signature && <Button size="sm" variant="outline" className="min-h-10" onClick={() => void dayActions.sendSignatureLinks([person])}><Send className="mr-1 h-4 w-4" />Send signature link</Button>}
          {acts.signature && <Button size="sm" variant="outline" className="min-h-10" onClick={() => void dayActions.copySignatureLink(person)}><Link2 className="mr-1 h-4 w-4" />Copy signature link</Button>}
        </div>}
        {acts.times && projectId && <section aria-label={`Today's times for ${r.name}`} className="rounded-md border p-3" data-testid="roster-times">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Today's times · {md(new Date().toISOString())}</h3>
          <div className="flex flex-wrap items-end gap-4">
            <label className="space-y-1 text-xs text-muted-foreground">In<span className="block text-sm text-foreground"><TimeCell label={`Time in for ${r.name}`} value={clock(first?.in_at) || dayActions.drafts[r.id] || ''} onCommit={v => dayActions.saveIn(person, stays, v)} /></span></label>
            <label className="space-y-1 text-xs text-muted-foreground">Out<span className="block text-sm text-foreground"><TimeCell endOfDay label={`Time out for ${r.name}`} value={displayClock(last?.out_at, tz, last?.in_at)} onCommit={v => dayActions.saveOut(person, stays, v)} /></span></label>
            <p className="pb-1.5 tabular-nums">{stays.length ? `${closed.toFixed(2)} h${last && !last.out_at ? ' · still open' : ''}` : ''}</p>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Four digits, 24-hour, {tz}. {stays.length ? stays.length > 1 ? `${stays.length} stays today: In changes the first, Out the last.` : 'Changes save when you leave the box and are logged.' : 'Enter the time in, then the time out, to add them to today.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {stays.length > 0 && <Button size="sm" variant="outline" className="min-h-10" onClick={() => setEditStays(r)}>Edit or remove stays…</Button>}
            {r.assignment && <Button size="sm" variant="outline" className="min-h-10" onClick={() => setLogFor(r)}>{stays.length ? 'Add another stay…' : 'Set arrival / log time…'}</Button>}
          </div>
        </section>}
        <p className="text-xs text-muted-foreground">Nothing here sends a text except “Send signature link”.</p>
      </>}
    </div>;
  };

  const w = (wide: number, tight: number) => (narrow ? tight : wide);
  const columns: EnhancedColumn<RosterRow>[] = [
    { key: 'name', header: 'Name', width: w(200, 190), wide: true, flex: true, wrap: true, getValue: r => r.name, render: r => <span className="flex min-w-0 items-center gap-2">
      <SecureAvatar bucket="personnel-photos" photoUrl={r.photo} alt="" className="h-6 w-6 shrink-0 text-[10px]" fallback={r.name.split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase()} />
      <Link to={`/personnel/${r.id}`} title={r.name} onClick={e => e.stopPropagation()} className="line-clamp-2 min-w-0 break-words text-[13px] font-medium leading-tight hover:text-primary hover:underline">{r.name}</Link>
      <AgencyBadge personId={r.id} />
      {r.assignment?.quiet_text_override && checkinOn && <BellRing className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Text even in quiet hours is on" />}
    </span> },
    { key: 'role', header: 'Role', width: w(140, 124), wide: true, getValue: r => r.role || (r.onRoster ? 'No role' : ''), render: r => r.role || <span className="text-muted-foreground">{r.onRoster ? 'No role' : '—'}</span> },
    { key: 'shift', header: 'Shift', width: w(100, 96), wide: true, getValue: r => (r.assignment && !r.demobilized ? CREW_SHORT[r.crew] : ''), render: r => <ShiftCell r={r} /> },
    { key: 'report', header: 'Report', width: w(100, 96), wide: true, align: 'right', getValue: r => r.reportAt ?? '', render: r => <span title={r.reportAt ? `${reportText(r)} ${tz}` : undefined}>{reportText(r) || '—'}</span> },
    { key: 'status', header: 'Status', width: w(152, 110), wide: true, getValue: r => ROSTER_STATUS_LABEL[r.status], render: r => <StatusCell r={r} /> },
    { key: 'today', header: 'Today', width: w(160, 124), wide: true, getValue: r => todayText(r), render: r => <TodayCell r={r} /> },
    { key: 'onboarding', header: 'Onboarding', width: 112, wide: true, defaultHidden: narrow, getValue: r => r.onboardingLabel, render: r => r.onboardingLabel ? <span className={cn(PILL, r.onboardingDone ? 'border-success/40 text-success' : 'border-warning/60 text-warning')}>{r.onboardingLabel}</span> : <span className="text-muted-foreground">—</span> },
    { key: 'text', header: 'Last text', width: w(160, 124), wide: true, getValue: r => textText(r), render: r => r.text ? <span className={cn('tabular-nums', TEXT_TONE[r.text.label])} title={`${r.textKind ? `${TEXT_KIND[r.textKind] ?? 'Text'} · ` : ''}${textText(r)}`}>{textShort(r)}</span> : <span className="text-muted-foreground">—</span> },
    { key: 'phone', header: 'Phone', width: 78, wide: true, align: 'right', getValue: r => phoneLast4(r.phone), render: r => !canWrite ? <span className="text-muted-foreground">—</span> : r.phone
      ? <button type="button" className="tabular-nums text-primary hover:underline" title="Message from the company line" aria-label={`Message ${r.name} from the company line`} onClick={e => { e.stopPropagation(); message(r); }}>{phoneLast4(r.phone)}</button>
      : <span className="text-warning" title="No phone on file">none</span> },
    { key: 'employer', header: 'Subcontractor', width: 160, wide: true, defaultHidden: narrow, getValue: r => r.employer, render: r => <>{r.employer}{r.nonBillable && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-warning align-middle" title="Non-billable" aria-label="Non-billable" />}</> },
    { key: 'days', header: 'Days', width: 68, wide: true, align: 'right', defaultHidden: narrow, getValue: r => r.days, render: r => <span title="Days with time on this site">{r.days || '—'}</span> },
    { key: 'shirt', header: 'Shirt', width: 70, wide: true, defaultHidden: true, getValue: r => r.shirt },
    { key: 'boot', header: 'Boot', width: 70, wide: true, defaultHidden: true, getValue: r => r.boot },
    { key: 'assigned', header: 'Assigned', width: 90, wide: true, align: 'right', defaultHidden: true, getValue: r => r.assignedAt ?? '', render: r => (r.assignedAt && r.assignedAt > '1971' ? md(r.assignedAt) : '—') },
    { key: 'commute', header: 'Commute', width: 92, wide: true, align: 'right', defaultHidden: true, getValue: r => r.commute ?? '', render: r => (r.commute != null ? `${r.commute} min` : '—') },
    { key: 'emergency', header: 'Emerg. contact', width: 124, wide: true, defaultHidden: true, getValue: r => (r.emergency == null ? '' : r.emergency ? 'Yes' : 'No'), render: r => (r.emergency == null ? '—' : r.emergency ? 'Yes' : <span className="text-warning">No</span>) },
    { key: 'notes', header: 'Notes', width: 200, wide: true, defaultHidden: true, getValue: r => r.notes },
    { key: 'actions', header: '', width: 44, wide: true, noExport: true, sortable: false, filterable: false, render: r => menu(r) },
  ];

  const chip = (key: RosterFilter | null, label: string, n: number, tone?: string, title?: string) => (
    <button key={label} type="button" title={title} aria-pressed={filter === key} onClick={() => setFilter(f => (key && f !== key ? key : null))} data-chip={key ?? 'total'}
      className={cn('inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap transition-colors', n > 0 ? tone : 'text-muted-foreground', (key ? filter === key : filter == null) && 'ring-2 ring-primary')}>
      {label}<span className="tabular-nums">{n}</span></button>
  );
  const hasNight = !!nightOption || counts.night > 0;
  const more: [RosterFilter, string, number, string][] = ([['call_list', 'On the call list', counts.call_list, 'border-warning/60 text-warning'], ['review', 'Arrival to review', counts.review, 'border-warning/60 text-warning'],
    ['cant_make_it', "Can't make it", counts.cant_make_it, 'border-destructive/60 text-destructive'], ['unassigned', 'Unassigned', counts.unassigned, ''], ['no_phone', 'No phone', counts.no_phone, 'border-warning/60 text-warning'],
    ['text_failed', 'Text failed', counts.text_failed, 'border-destructive/60 text-destructive']] as [RosterFilter, string, number, string][]).filter(x => x[2] > 0);
  const moreCount = more.reduce((n, x) => n + x[2], 0);
  const groupBy = group === 'none' ? null : {
    key: (r: RosterRow) => (group === 'shift' ? (r.assignment && !r.demobilized ? r.crew : 'off') : group === 'status' ? r.status : group === 'role' ? r.role || 'No role' : r.employer),
    label: (k: string) => (group === 'shift' ? (k === 'off' ? 'Not on the roster' : CREW_LABEL[k as keyof typeof CREW_LABEL]) : group === 'status' ? ROSTER_STATUS_LABEL[k as RosterStatus] : k),
    order: group === 'shift' ? ['unset', 'day', 'night', 'off'] : group === 'status' ? (ROSTER_STATUS_ORDER as string[]) : undefined,
  };
  const bulk = (_: RosterRow[], clear: () => void) => <>
    <span className="text-muted-foreground">Set shift</span>
    {shifts.map(s => <Button key={s.key} size="sm" variant="outline" className="h-7" disabled={!pickedActive.length || setShift.isPending} title={`${shiftLabel(s)} · no text is sent`} onClick={() => saveShift(pickedActive.map(r => r.assignment!.id), s.key, clear)} data-bulk-shift={s.key}>{s.key === 'day' ? 'Day' : 'Night'}</Button>)}
    <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="h-7" disabled={!picked.length || dayActions.busy} data-testid="bulk-today">Today<ChevronRight className="ml-1 h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs">Today, for the selected people · no text is sent</DropdownMenuLabel>
        <DropdownMenuItem disabled={!projectId} onSelect={() => void bulkToday('on_site', clear)}>Mark on site</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void bulkToday('day_off', clear)}>Day off</DropdownMenuItem>
        <DropdownMenuItem className="text-destructive" onSelect={() => void bulkToday('no_show', clear)}>No-show</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu>
    <Button size="sm" variant="outline" className="h-7" disabled={!picked.some(r => r.onRoster)} onClick={() => setTextIds(picked.filter(r => r.onRoster).map(r => r.id))}><MessageSquare className="mr-1 h-3.5 w-3.5" />Text site details</Button>
    <Button size="sm" variant="outline" className="h-7" disabled={!picked.some(r => r.onRoster)} onClick={() => setStepIds(picked.filter(r => r.onRoster).map(r => r.id))}><Send className="mr-1 h-3.5 w-3.5" />Send next step</Button>
    <Button size="sm" variant="outline" className="h-7 text-destructive" disabled={!pickedActive.length || !projectId} onClick={() => setEndDlg({ list: pickedActive.map(r => r.assignment!), names: `${pickedActive.length} ${pickedActive.length === 1 ? 'person' : 'people'}`, date: today, demob: true })}>Unassign from project</Button>
    <Popover><PopoverTrigger asChild><Button size="sm" variant="outline" className="h-7">More<ChevronDown className="ml-1 h-3.5 w-3.5" /></Button></PopoverTrigger>
      <PopoverContent align="start" className="flex w-72 flex-col gap-2 [&_button]:justify-start">
        <PersonnelBulkActions people={picked.map(r => { const [first, ...rest] = r.name.split(' '); return { id: r.id, first_name: first ?? '', last_name: rest.join(' '), phone: r.phone }; })} worksFor={p => rows.find(r => r.id === p.id)?.employer ?? 'FRG'} onDone={clear} locationId={locationId} />
      </PopoverContent></Popover>
  </>;
  const groupPicker = <Select value={group} onValueChange={v => setGroup(v as GroupKey)}><SelectTrigger className="h-8 w-auto gap-1 text-xs" aria-label="Group roster by"><span className="text-muted-foreground">Group:</span><SelectValue /></SelectTrigger>
    <SelectContent>{GROUPS.map(([k, l]) => <SelectItem key={k} value={k} className="text-xs">{l}</SelectItem>)}</SelectContent></Select>;
  const open = detail ? rows.find(r => r.id === detail) ?? all.find(r => r.id === detail) : null;
  const tableId = `site-roster${narrow ? '-n' : ''}:${user?.id ?? 'anon'}`;

  return <section aria-label="Roster" className="space-y-1.5 [&_td]:text-[13px]" data-testid="site-roster">
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Roster summary" data-testid="roster-summary">
      {chip(null, 'Total', counts.total, 'text-foreground')}
      {chip('day', 'Day', counts.day, 'text-foreground', dayOption ? shiftLabel(dayOption) : undefined)}
      {hasNight && chip('night', 'Night', counts.night, 'text-foreground', nightOption ? shiftLabel(nightOption) : undefined)}
      {chip('unset', 'Not set', counts.unset, 'border-warning/60 text-warning', 'Shift not set')}
      <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
      {chip('checked_in', 'Checked in', counts.checked_in, 'border-info/60 text-info')}
      {chip('on_site', 'On site', counts.on_site, 'border-success/60 text-success', 'On site today')}
      {chip('late', 'Late', counts.late, 'border-destructive/60 text-destructive')}
      {chip('not_arrived', 'Not arrived', counts.not_arrived, 'border-warning/60 text-warning', 'Report time has passed today, no arrival or clock-in yet')}
      <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
      {chip('onboarding', narrow && !mobile ? 'Onboarding' : 'Onboarding incomplete', counts.onboarding, 'border-warning/60 text-warning', 'Onboarding incomplete')}
      {chip('wants_back', narrow && !mobile ? 'Wants back' : 'Wants back in', counts.wants_back, 'border-warning/60 text-warning', 'Unassigned for no check-in and asked to be put back')}
      <span className="flex-1" />
      <Popover><PopoverTrigger asChild><Button size="sm" variant={more.some(x => x[0] === filter) ? 'secondary' : 'outline'} className="h-7 px-2 text-xs" title="Needs attention">{narrow && !mobile ? 'Attention' : 'Needs attention'} ({moreCount})<ChevronDown className="ml-1 h-3.5 w-3.5" /></Button></PopoverTrigger>
        <PopoverContent align="end" collisionPadding={{ top: 8, bottom: 96, left: 8, right: 8 }} className="w-[min(24rem,calc(100vw-1.5rem))] max-h-[70vh] space-y-2 overflow-auto p-2 text-sm">
          {more.length ? <div className="flex flex-wrap gap-1.5">{more.map(([k, l, n, tone]) => chip(k, l, n, tone))}</div> : <p className="px-1 text-xs text-success">Nothing else needs attention.</p>}
          {filter && <button type="button" className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-xs hover:bg-muted" onClick={() => setFilter(null)}><Check className="h-3.5 w-3.5 text-primary" />Show everyone again</button>}
          {canWrite && <div className="border-t pt-2"><SizeSummary people={rows.filter(r => r.onRoster).map(r => ({ shirt_size: r.shirt || null, boot_size: r.boot || null }))} /></div>}
          {attention && <div className="border-t pt-2">{attention}</div>}
        </PopoverContent></Popover>
    </div>

    {isError ? <p role="alert" className="text-sm text-destructive">The roster could not be loaded.</p> : isLoading ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div> :
      <EnhancedDataTable key={tableId} snug pageScroll defaultPageSize={0} tableId={tableId} data={data} columns={columns} groupBy={groupBy}
        selectable={canWrite} selectedIds={sel} onSelectionChange={ids => setSelected([...ids])} bulkActions={bulk} onRowClick={r => setDetail(r.id)}
        exportName={`roster-${(locationName ?? 'site').replace(/[^\w-]+/g, '-')}`} searchPlaceholder="Search roster…" emptyText={filter ? 'Nobody matches this filter.' : 'Nobody is on this roster yet.'}
        toolbar={<>{groupPicker}{toolbar}</>}
        mobileCard={r => <button type="button" onClick={() => setDetail(r.id)} className="block min-h-11 w-full py-1 text-left" aria-label={`Details for ${r.name}`}>
          <span className="flex items-center gap-2"><span className="min-w-0 flex-1 break-words text-sm font-medium">{r.name}</span><StatusCell r={r} /></span>
          <span className="block text-xs text-muted-foreground">{[r.role || 'No role', r.assignment && !r.demobilized ? CREW_SHORT[r.crew] === 'Not set' ? 'Shift not set' : CREW_SHORT[r.crew] : '', todayText(r)].filter(Boolean).join(' · ')}</span>
        </button>} />}

    <Sheet open={!!open} onOpenChange={o => { if (!o) setDetail(null); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md" data-testid="roster-detail">
        {open && <RosterDetail tab={detailTab} onTab={setDetailTab} todayTab={todayPanel(open)} r={open} locationId={locationId} tz={tz} canWrite={canWrite} stamp={stamp} reportText={reportText(open)} todayText={todayText(open)} textText={textText(open)} menu={menu(open)} onMessage={() => message(open)} shiftCell={<ShiftCell r={open} />} />}
      </SheetContent>
    </Sheet>

    {textIds && <SendSiteTextDialog open onOpenChange={o => { if (!o) setTextIds(null); }} personnelIds={textIds} locationId={locationId} />}
    {stepIds && <SendNextStepDialog open locationId={locationId} personnelIds={stepIds} onOpenChange={o => { if (!o) setStepIds(null); }} />}
    {logFor && projectId && <LogTimeDialog open onOpenChange={o => { if (!o) { setLogFor(null); refetchToday(); } }} projectId={projectId} personnelId={logFor.id} personName={logFor.name} locationId={locationId} defaultDate={today} />}
    <AddExpenseDialog open={!!expenseFor} onOpenChange={o => { if (!o) setExpenseFor(undefined); }} projectId={projectId} personnelId={expenseFor} lockProject />
    {editStays && projectId && <EditStayTimesDialog projectId={projectId} ids={todayStays(editStays).map(s => s.id)} personName={editStays.name} day={today} onClose={() => { setEditStays(null); refetchToday(); }} />}
    <CheckinApproveDialog key={approving?.checkinRow?.id ?? 'none'} row={approving?.checkinRow ?? null} zone={tz} onClose={() => setApproving(null)} onChanged={refreshCheckin} />

    <Dialog open={!!roleDlg} onOpenChange={o => !o && !changeRole.isPending && setRoleDlg(null)}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle>Change position</DialogTitle></DialogHeader>
      {roleDlg && <div className="space-y-3">
        <div><Label>New position</Label><RoleSelect value={roleDlg.role} canEdit priorityRoles={reqRoles} onChange={role => setRoleDlg({ ...roleDlg, role })} /></div>
        <div className="grid grid-cols-2 gap-2"><div><Label htmlFor="role-date">Effective from</Label><Input id="role-date" type="date" value={roleDlg.date} onChange={e => setRoleDlg({ ...roleDlg, date: e.target.value })} /></div>
          <div><Label htmlFor="role-time">Time (24h)</Label><Time24Input id="role-time" value={roleDlg.time} onChange={e => setRoleDlg({ ...roleDlg, time: e.target.value })} /></div></div>
        <p className="text-xs text-muted-foreground">Earlier days keep "{roleDlg.a.role_label || 'No role'}" on timesheets and sheets. No text is sent. {tz}</p>
      </div>}
      <DialogFooter><Button variant="outline" onClick={() => setRoleDlg(null)}>Cancel</Button>
        <Button disabled={!roleDlg || roleDlg.role === roleDlg.a.role_label || !isHHmm(roleDlg.time) || !roleDlg.date || changeRole.isPending} onClick={() => {
          if (!roleDlg) return; const at = locationTimeIso(roleDlg.date, roleDlg.time, tz); if (!at) return;
          changeRole.mutate({ assignment: roleDlg.a, role_label: roleDlg.role, effective_from: at }, { onSuccess: () => setRoleDlg(null) });
        }}>{changeRole.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save</Button></DialogFooter>
    </DialogContent></Dialog>

    <Dialog open={!!missionDlg} onOpenChange={o => !o && setMissionDlg(null)}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle>Off-site mission today</DialogTitle></DialogHeader>
      {missionDlg && <div><Label htmlFor="mission-note">Where / what</Label><Input id="mission-note" maxLength={200} value={missionDlg.note} onChange={e => setMissionDlg({ ...missionDlg, note: e.target.value })} placeholder="e.g. Supply run to Lakeland depot" /></div>}
      <DialogFooter><Button variant="outline" onClick={() => setMissionDlg(null)}>Cancel</Button>
        <Button disabled={!missionDlg?.note.trim() || setMission.isPending} onClick={() => missionDlg && setMission.mutate({ id: missionDlg.a.id, location_id: locationId, day: today, note: missionDlg.note.trim() }, { onSuccess: () => setMissionDlg(null) })}>Save</Button></DialogFooter>
    </DialogContent></Dialog>

    <Dialog open={!!endDlg} onOpenChange={o => !o && setEndDlg(null)}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle>{endDlg?.demob ? 'Unassign from project' : 'Remove from site'}{endDlg ? ` · ${endDlg.names}` : ''}</DialogTitle></DialogHeader>
      {endDlg && <div className="space-y-2">
        <Label htmlFor="end-date">Last day on site</Label>
        <Input id="end-date" type="date" max={today} value={endDlg.date} onChange={e => setEndDlg({ ...endDlg, date: e.target.value })} />
        <p className="text-xs text-muted-foreground">From the next day on they stop counting toward staffing and drop off attendance lists, rosters and shift texts. All time through this day stays on timesheets. Backdating is allowed. No text is sent.</p>
      </div>}
      <DialogFooter><Button variant="outline" onClick={() => setEndDlg(null)}>Cancel</Button>
        <Button variant="destructive" disabled={!endDlg?.date || endAssignment.isPending || setStatus.isPending} onClick={() => void runEnd()}>{(endAssignment.isPending || setStatus.isPending) && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Confirm</Button></DialogFooter>
    </DialogContent></Dialog>
  </section>;
}

/** Side panel: the person's assignment, check-in record, today and the texts sent to them at this site. Nothing here pushes the table down. */
function RosterDetail({ tab, onTab, todayTab, r, locationId, tz, canWrite, stamp, reportText, todayText, textText, menu, onMessage, shiftCell }: {
  tab: 'details' | 'today'; onTab: (t: 'details' | 'today') => void; todayTab: ReactNode;
  r: RosterRow; locationId: string; tz: string; canWrite: boolean; stamp: (iso: string | null | undefined) => string; reportText: string; todayText: string; textText: string; menu: ReactNode; onMessage: () => void; shiftCell: ReactNode;
}) {
  const texts = useQuery({
    queryKey: ['site-texts', 'roster-person', locationId, r.id], enabled: canWrite,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('worker_messages').select('id,kind,channel,status,created_at,status_at').eq('location_id', locationId).eq('personnel_id', r.id).order('created_at', { ascending: false }).limit(40);
      if (error) throw error;
      return (data ?? []) as { id: string; kind: string; channel: string; status: string; created_at: string; status_at: string | null }[];
    },
  });
  const ck = r.checkinRow;
  /** Always with the date: these can be days old. */
  const full = (iso: string | null | undefined) => (iso ? `${localDay(iso, tz).slice(5).replace('-', '/')} ${localTime(iso, tz).replace(':', '')}` : '');
  const line = (label: string, value: ReactNode) => value ? <div className="flex items-start justify-between gap-3 py-1 text-sm"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right">{value}</dd></div> : null;
  const block = (title: string, body: ReactNode) => <section className="border-t pt-3"><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>{body}</section>;
  return <div className="space-y-3">
    <SheetHeader className="text-left">
      <SheetTitle className="flex items-center gap-2 pr-8"><span className="min-w-0 flex-1 break-words">{r.name}</span>{menu}</SheetTitle>
      <SheetDescription>{[r.role || 'No role', r.employer].join(' · ')}</SheetDescription>
    </SheetHeader>
    <div className="flex flex-wrap items-center gap-2">
      <span className={cn(PILL, STATUS_TONE[r.status])}>{ROSTER_STATUS_LABEL[r.status]}</span>
      {r.wantsBack && <span className={cn(PILL, 'border-warning/60 text-warning')}>Wants back in</span>}
      {r.callList && <span className={cn(PILL, 'border-warning/60 text-warning')}>Call list</span>}
      {canWrite && r.phone && <Button size="sm" variant="outline" className="ml-auto h-8" onClick={onMessage}><MessageSquare className="mr-1 h-3.5 w-3.5" />Message {phoneLast4(r.phone)}</Button>}
    </div>
    <Tabs value={tab} onValueChange={v => onTab(v as 'details' | 'today')}>
      <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="details">Details</TabsTrigger><TabsTrigger value="today">Today</TabsTrigger></TabsList>
      <TabsContent value="today" className="mt-3">{todayTab}</TabsContent>
      <TabsContent value="details" className="mt-3 space-y-3">
    {block('Assignment', <dl>
      {line('Shift', shiftCell)}
      {line('Report', reportText && `${reportText} ${tz}`)}
      {line('Assigned', r.assignedAt && r.assignedAt > '1971' ? full(r.assignedAt) : '')}
      {line('Days on site', r.days ? String(r.days) : '')}
      {line('Onboarding', r.onboardingLabel)}
      {line('Sizes', [r.shirt && `Shirt ${r.shirt}`, r.boot && `Boot ${r.boot}`].filter(Boolean).join(' · '))}
      {line('Commute', r.commute != null ? `${r.commute} min drive` : '')}
      {line('Emergency contact', r.emergency == null ? '' : r.emergency ? 'On file' : 'Not on file')}
      {line('Notes', r.notes)}
    </dl>)}
    {ck && block('First-day check-in', <dl>
      {line('Status', `${CHECKIN_LABEL[ck.status] ?? ck.status}${ck.checked_in_via === 'phone' ? ' · by phone' : ''}${ck.late_add ? ' · last-minute add' : ''}`)}
      {line('Starts', full(ck.start_at))}
      {ck.status === 'booked' && line('Check in by', full(ck.deadline_at))}
      {line('On my way', ck.on_my_way_at ? `${stamp(ck.on_my_way_at)}${ck.eta_minutes != null ? ` · ETA ${stamp(new Date(Date.parse(ck.on_my_way_at) + ck.eta_minutes * 60_000).toISOString())}` : ''}` : '')}
      {line('Call list since', full(ck.call_list_at))}
      {line('Unassigned', full(ck.unassigned_at))}
      {line('Asked to be put back', full(ck.reinstate_requested_at))}
    </dl>)}
    {canWrite && block('Texts at this site', texts.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : !texts.data?.length ? <p className="text-sm text-muted-foreground">{textText || 'No texts logged for this site.'}</p> : <ul className="divide-y text-sm">
      {texts.data.map(m => <li key={m.id} className="flex items-center justify-between gap-3 py-1"><span className="min-w-0 break-words">{TEXT_KIND[m.kind] ?? m.kind.replace(/_/g, ' ')}{m.channel !== 'sms' ? ` · ${m.channel}` : ''}</span><span className={cn('shrink-0 tabular-nums', m.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>{m.status} {full(m.status === 'delivered' ? m.status_at ?? m.created_at : m.created_at)}</span></li>)}
    </ul>)}
      </TabsContent>
    </Tabs>
  </div>;
}
