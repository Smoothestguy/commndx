import { AgencyBadge } from '@/components/personnel/AgencyBadge';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { CREW_LABEL, CREW_RANK, CREW_SHORT, crewCounts, crewOf, type CrewFilter } from '@/lib/shiftCrew';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { UserCheck, MessageSquare, MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePersonKinds, agencyLabel, agenciesAmong, matchesAgency } from '@/lib/personKind';
import { DAY_GROUPS, DAY_STATUS_LABEL, type DayStatus, type DaySummary, type LinkStatus, type Resolution } from '@/lib/dayStatus';

export type DayResolution = { id: string; personnel_id: string; reason: Resolution };

/** Day off / Other site / No-show marks — never worked time, hours, headcount or billing. */
export function useDayResolutions(locationId: string, day: string) {
  return useQuery({ queryKey: ['location-day-resolutions', locationId, day], queryFn: async () => {
    const r = await supabase.from('location_day_resolutions').select('id,personnel_id,reason').eq('location_id', locationId).eq('day', day);
    if (r.error) throw r.error; return (r.data ?? []) as DayResolution[];
  } });
}

export type DayRow = {
  id: string; name: string; role: string | null; shift: string; status: DayStatus;
  /** The crew on their roster entry (day / night); empty while no shift is set. Sections and the shift filter use it. */
  crew?: 'day' | 'night' | null;
  /** "Auto — clocked in 0658 · geofence", "Manual — Jaime 0710", or what the link says ("Link opened", "Text sent 12/10"). */
  how: string; last: string; lastWarn?: boolean;
  link: LinkStatus | null; hasStay: boolean; onRoster: boolean; resolutionId?: string; declineReason?: string | null; needsRide?: boolean | null; signatureMissing?: boolean; demobilized?: boolean;
  /** Staff switched on "Text even in quiet hours" for this person at this site. */
  quietText?: boolean;
};

const PILL: Record<DayStatus, string> = {
  not_confirmed: 'border-warning/60 text-warning', cant_make_it: 'border-destructive/60 text-destructive', confirmed: 'border-info/60 text-info',
  on_site: 'border-success/60 text-success', day_off: 'border-border text-muted-foreground', other_site: 'border-border text-muted-foreground', no_show: 'border-destructive/60 text-destructive',
};

/**
 * One list for the day, grouped by status. A row tap marks someone on site; everything else lives in the ⋯ menu.
 * Statuses are derived (src/lib/dayStatus.ts) from stays, site-sheet signatures, day marks and confirmation links.
 */
export function DayConfirmationList({ rows, summary, canWrite, canMark, busy, onMarkOnSite, onResolve, onClearMark, onDemob, onText, onSignature, onEditTimes, rowMenuExtra }: {
  rowMenuExtra?: (r: DayRow) => ReactNode;
  rows: DayRow[]; summary: DaySummary; canWrite: boolean; /** False for future days: nobody can be on site yet. */ canMark: boolean; busy: boolean;
  onMarkOnSite: (ids: string[]) => void; onResolve: (ids: string[], reason: Resolution) => void; onClearMark: (resolutionId: string) => void;
  onDemob: (id: string) => void; onText: (ids: string[]) => void; onSignature: (ids: string[]) => void; onEditTimes: (id: string) => void;
}) {
  const [sel, setSel] = useState<string[]>([]);
  const kinds = usePersonKinds().data;
  const [agencyFilter, setAgencyFilter] = useState('all');
  const agencyNames = useMemo(() => agenciesAmong(rows.map(r => r.id), kinds), [rows, kinds]);
  const agencyPick = agencyFilter === 'all' || agencyFilter === 'none' || agencyNames.includes(agencyFilter) ? agencyFilter : 'all';
  const [crewFilter, setCrewFilter] = useState<CrewFilter>('all');
  const rosterRows = rows.filter(r => r.onRoster);
  const crewN = crewCounts(rosterRows, r => r.crew);
  const showCrew = crewN.day + crewN.night > 0;
  const crewPick: CrewFilter = showCrew ? crewFilter : 'all';
  const groups = useMemo(() => DAY_GROUPS.map(g => ({ ...g, rows: rows.filter(r => g.statuses.includes(r.status) && matchesAgency(r.id, agencyPick, kinds) && (crewPick === 'all' || (r.onRoster && crewOf(r.crew) === crewPick)))
    .sort((a, b) => CREW_RANK[crewOf(a.crew)] - CREW_RANK[crewOf(b.crew)] || a.name.localeCompare(b.name)) })).filter(g => g.rows.length), [rows, agencyPick, kinds, crewPick]);
  const selectable = (r: DayRow) => r.onRoster && r.status !== 'on_site';
  const selected = sel.filter(id => rows.some(r => r.id === id && selectable(r)));
  const notConfirmed = rows.filter(r => r.status === 'not_confirmed' && r.onRoster).map(r => r.id);
  const act = (fn: () => void) => { fn(); setSel([]); };
  const stat = (label: string, n: number, tone?: string, extra?: string) => (
    <div className="min-w-[5.5rem] flex-1 rounded-md border px-2.5 py-1.5" data-stat={label}>
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={cn('text-lg font-semibold tabular-nums leading-tight', n > 0 && tone)}>{n}{extra && <span className="ml-1 text-xs font-normal text-muted-foreground">{extra}</span>}</dd>
    </div>
  );
  return <section aria-label="Daily confirmation list" className="space-y-3" data-testid="day-confirmation-list">
    <dl className="flex flex-wrap gap-2" aria-label="Day summary" data-testid="day-summary">
      {stat('Assigned', summary.assigned)}
      {stat('Confirmed', summary.confirmed, 'text-info')}
      {stat('On site', summary.onSite, 'text-success', summary.onSite ? `auto ${summary.auto} / manual ${summary.manual}` : undefined)}
      {stat('Not confirmed', summary.notConfirmed, 'text-warning')}
      {stat("Can't make it", summary.cantMakeIt, 'text-destructive')}
      {stat('No-show', summary.noShow, 'text-destructive')}
    </dl>
    {canWrite && rows.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" className="min-h-10" disabled={busy || !notConfirmed.length} onClick={() => onText(notConfirmed)} data-testid="text-not-confirmed"><MessageSquare className="mr-1 h-4 w-4" />Text not confirmed{notConfirmed.length ? ` (${notConfirmed.length})` : ''}</Button>
      {selected.length > 0 && <>
        <span className="text-xs text-muted-foreground">{selected.length} selected</span>
        <Button size="sm" className="min-h-10" disabled={busy || !canMark} onClick={() => act(() => onMarkOnSite(selected))}>Mark selected on site</Button>
        <Button size="sm" variant="outline" className="min-h-10 text-destructive" disabled={busy} onClick={() => act(() => onResolve(selected, 'no_show'))}>Mark no-show</Button>
      </>}
    </div>}
    {agencyNames.length > 0 && <div role="group" aria-label="Filter day list by agency" className="flex flex-wrap gap-2">
      {[['all', 'Everyone'], ...agencyNames.map(n => [n, `Subcontractor: ${n}`]), ['none', 'Not subcontractor']].map(([value, label]) => (
        <Button key={value} type="button" size="sm" variant={agencyPick === value ? 'default' : 'outline'} aria-pressed={agencyPick === value} className="min-h-11 max-w-full whitespace-normal break-words text-left sm:min-h-9" onClick={() => setAgencyFilter(value)}>{label}</Button>))}
    </div>}
    {showCrew && <div role="group" aria-label="Filter day list by shift" className="flex flex-wrap gap-2" data-testid="day-shift-filter">
      {([['all', `All shifts ${rosterRows.length}`], ['day', `${CREW_SHORT.day} ${crewN.day}`], ['night', `${CREW_SHORT.night} ${crewN.night}`], ...(crewN.unset ? [['unset', `${CREW_SHORT.unset} ${crewN.unset}`]] : [])] as [CrewFilter, string][]).map(([value, label]) => (
        <Button key={value} type="button" size="sm" variant={crewPick === value ? 'default' : 'outline'} aria-pressed={crewPick === value} className="min-h-11 sm:min-h-9" onClick={() => setCrewFilter(value)}>{label}</Button>))}
    </div>}
    {rows.length === 0 ? <p className="text-sm text-muted-foreground">No one is assigned to this location on this day.</p> : groups.length === 0 ? <p className="text-sm text-muted-foreground">Nobody matches these filters.</p> : groups.map(g => (
      <div key={g.key} className="rounded-md border" data-group={g.key}>
        <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5">
          {canWrite && g.rows.some(selectable) && <Checkbox aria-label={`Select all ${g.label}`} checked={g.rows.filter(selectable).every(r => selected.includes(r.id))}
            onCheckedChange={v => setSel(s => v ? [...new Set([...s, ...g.rows.filter(selectable).map(r => r.id)])] : s.filter(id => !g.rows.some(r => r.id === id)))} />}
          <h3 className="text-sm font-semibold">{g.label} · {g.rows.length}</h3>
        </div>
        <ul className="divide-y">{g.rows.map((r, i) => { const k = crewOf(r.crew); const split = showCrew && new Set(g.rows.map(x => crewOf(x.crew))).size > 1 && (i === 0 || crewOf(g.rows[i - 1].crew) !== k); return (<Fragment key={r.id}>
          {split && <li className="bg-muted/20 px-3 py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground" data-crew-section={k}>{CREW_LABEL[k]} · {g.rows.filter(x => crewOf(x.crew) === k).length}</li>}
          <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2" data-person={r.id} data-status={r.status}>
            {canWrite && selectable(r) && <Checkbox aria-label={`Select ${r.name}`} checked={selected.includes(r.id)} onCheckedChange={v => setSel(s => v ? [...s, r.id] : s.filter(x => x !== r.id))} />}
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate text-sm font-medium">{r.name || 'Unnamed'}{r.role && <span className="font-normal text-muted-foreground"> · {r.role}</span>}{r.shift && <span className="font-normal text-muted-foreground"> · {r.shift}</span>}</p>
              {agencyLabel(kinds?.[r.id]) && <p data-testid="day-agency"><AgencyBadge personId={r.id} /></p>}
              <p className={cn('truncate text-xs', r.lastWarn ? 'text-warning' : 'text-muted-foreground')}>{[r.how, r.last, r.needsRide ? 'Needs a ride' : '', r.declineReason ? `“${r.declineReason}”` : '', r.signatureMissing ? 'Signature missing' : '', r.quietText ? 'Text even in quiet hours' : ''].filter(Boolean).join(' · ')}</p>
            </div>
            <span className={cn('shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium', PILL[r.status])} data-testid="status-pill">{DAY_STATUS_LABEL[r.status]}</span>
            {canWrite && r.onRoster && r.status !== 'on_site' && canMark && <Button size="sm" className="min-h-10 shrink-0" disabled={busy} onClick={() => onMarkOnSite([r.id])} aria-label={`Mark ${r.name} on site`}><UserCheck className="mr-1 h-4 w-4" />Mark on site</Button>}
            <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" aria-label={`More actions for ${r.name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
              {canWrite && r.onRoster && <DropdownMenuItem className="min-h-10" onSelect={() => onText([r.id])}>{r.link ? 'Resend assignment text / link' : 'Text assignment details'}</DropdownMenuItem>}
              {canWrite && r.hasStay && <DropdownMenuItem className="min-h-10" onSelect={() => onSignature([r.id])}>Send signature link</DropdownMenuItem>}
              {canWrite && r.hasStay && <DropdownMenuItem className="min-h-10" onSelect={() => onEditTimes(r.id)}>Edit times…</DropdownMenuItem>}
              {canWrite && r.onRoster && !r.hasStay && (['day_off', 'other_site', 'no_show'] as const).filter(x => x !== r.status).map(x => <DropdownMenuItem key={x} className="min-h-10" onSelect={() => onResolve([r.id], x)}>{DAY_STATUS_LABEL[x]}</DropdownMenuItem>)}
              {canWrite && r.resolutionId && <DropdownMenuItem className="min-h-10" onSelect={() => onClearMark(r.resolutionId!)}>Clear “{DAY_STATUS_LABEL[r.status]}”</DropdownMenuItem>}
              {r.onRoster && rowMenuExtra?.(r)}
              {canWrite && r.onRoster && !r.demobilized && <DropdownMenuItem className="min-h-10 text-destructive" onSelect={() => onDemob(r.id)}>Unassign from project…</DropdownMenuItem>}
              {canWrite && <DropdownMenuSeparator />}
              <DropdownMenuItem asChild className="min-h-10"><Link to={`/personnel/${r.id}`}>Open profile</Link></DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>
          </li>
        </Fragment>); })}</ul>
      </div>
    ))}
  </section>;
}
