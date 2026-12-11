import {perDiemText} from '@/lib/locationPerDiem';
import {useLocationPerDiemCounts} from '@/hooks/useLocationPerDiem';
import { EnhancedDataTable, StatusPill, type EnhancedColumn } from '@/components/shared/EnhancedDataTable';
import { useSessionState } from '@/hooks/useSessionState';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import { MapPin, MapPinOff, Inbox, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { formatLocalDate } from '@/lib/dateUtils';
import { locationHref } from '@/lib/navigationState';
import { currentWeekStart } from '@/lib/shifts';
import type { ProjectLocation } from '@/integrations/supabase/hooks/useProjectLocations';
import type { LocationStaffingSummary } from '@/integrations/supabase/hooks/useLocationStaffing';
import { useLocationAuthorization } from '@/hooks/useLocationAuthorization';
import { useLocationCommandCenter } from '@/hooks/useLocationCommandCenter';
import { useLocationRequests, KIND_LABEL } from '@/hooks/useLocationRequests';
import { useReconciliation, closeBlockers } from '@/hooks/useReconciliation';
import { attention, roleGaps, sortByAttention, worstRole, type Severity } from '@/lib/commandCenter';
import { FieldRequestsDialog, RequestActions } from './FieldRequestsDialog';
import { useUserRole } from '@/hooks/useUserRole';
import { useProjectAssetBilling } from '@/integrations/supabase/hooks/useAssetAssignments';
import { insuranceExpiringSoon } from '@/lib/assetCost';
import { format } from 'date-fns';

type FilterKey = 'attention' | 'under' | 'over' | 'assets' | 'join' | 'punches' | 'tos' | 'ext' | 'late' | 'requests';
const KIND_SHORT: Record<string, string> = { initial: 'Initial', increase: 'Increase', decrease: 'Decrease', demobilization: 'Demobe' };
const tone: Record<Severity, string> = { red: 'text-destructive border-destructive/40 bg-destructive/10', amber: 'text-warning border-warning/40 bg-warning/10', ok: 'text-success border-success/40' };

export function LocationsCommandCenter({ projectId, locations, staffing, canWrite }: {
  projectId: string; locations: ProjectLocation[]; staffing?: Record<string, LocationStaffingSummary>; canWrite: boolean;
}) {
  const navigate = useNavigate();
  const perDiemCounts=useLocationPerDiemCounts(locations.filter(l=>l.per_diem_days!=null).map(l=>l.id));
  const auth = useLocationAuthorization(locations);
  const ops = useLocationCommandCenter(projectId, locations);
  const reqs = useLocationRequests(locations.map(l => l.id));
  const recon = useReconciliation(projectId, currentWeekStart(), canWrite);
  const { isAdmin, isManager } = useUserRole();
  const assetRows = useProjectAssetBilling(isAdmin || isManager ? projectId : undefined).rows;
  const insuranceDue = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd'), seen = new Set<string>();
    return assetRows.filter(r => r.status === 'active' && !r.end_at && r.assets && insuranceExpiringSoon(r.assets.insurance_expires_on, today) && !seen.has(r.asset_id) && seen.add(r.asset_id));
  }, [assetRows]);
  const blocks = recon.data ? closeBlockers(recon.data.rows, recon.data.resolutions).length : 0;
  const [filter, setFilter] = useSessionState<FilterKey | null>(`locations:${projectId}:filter`, null);
  const [status, setStatus] = useSessionState<'all' | 'active' | 'inactive'>(`locations:${projectId}:status`, 'active');
  const [reqFor, setReqFor] = useState<ProjectLocation | null>(null);

  const rows = useMemo(() => sortByAttention(locations.map(l => {
    const s = staffing?.[l.id], a = auth.data?.[l.id], o = ops.data?.[l.id];
    const gaps = roleGaps(a?.levels, s?.byRole ?? {});
    const worst = worstRole(gaps);
    const authorized = a ? a.positions : (s?.needed ?? 0);
    const actual = a ? a.actual : (s?.assigned ?? 0);
    const openReqs = (reqs.data ?? []).filter(r => r.location_id === l.id && (r.status === 'open' || r.status === 'accepted'));
    const severity = attention({ staffSeverity: worst.severity, assetUnder: a?.assetUnder ?? 0, assetOver: a?.assetOver ?? 0, late: o?.late ?? 0,
      joinPending: o?.joinPending ?? 0, openPunches: o?.openPunches ?? 0, pendingTOs: o?.pendingTOs ?? 0, extPending: o?.extPending ?? 0, openRequests: openReqs.filter(r => r.status === 'open').length });
    return { l, name: l.name, severity, gaps, worst, authorized, actual, a, o, openReqs, notChecked: Math.max(0, (s?.assigned ?? 0) - (o?.checkedToday ?? 0)), pending: s?.pending ?? 0 };
  })), [locations, staffing, auth.data, ops.data, reqs.data]);

  const live = useMemo(() => rows.filter(r => r.l.status !== 'closed'), [rows]);
  const closedRows = useMemo(() => rows.filter(r => r.l.status === 'closed').sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const [showClosed, setShowClosed] = useSessionState(`locations:${projectId}:closed`, false);
  const totals = useMemo(() => ({
    crew: live.reduce((n, r) => n + (staffing?.[r.l.id]?.assigned ?? 0), 0),
    under: live.filter(r => r.gaps.some(g => g.under > 0)).length,
    over: live.filter(r => r.gaps.some(g => g.over > 0)).length,
    assets: live.reduce((n, r) => n + (r.a?.assetUnder ?? 0), 0),
    join: live.reduce((n, r) => n + (r.o?.joinPending ?? 0), 0),
    punches: live.reduce((n, r) => n + (r.o?.openPunches ?? 0), 0),
    tos: live.reduce((n, r) => n + (r.o?.pendingTOs ?? 0), 0),
    ext: live.reduce((n, r) => n + (r.o?.extPending ?? 0), 0),
    late: live.reduce((n, r) => n + (r.o?.late ?? 0), 0),
    requests: live.reduce((n, r) => n + r.openReqs.filter(q => q.status === 'open').length, 0),
    attention: live.filter(r => r.severity !== 'ok').length,
  }), [live, staffing]);

  const match = (r: (typeof rows)[number]) => {
    if (r.l.status === 'closed') return false;
    if (status === 'active' && r.l.status !== 'active') return false;
    if (status === 'inactive' && r.l.status === 'active') return false;
    switch (filter) {
      case 'attention': return r.severity !== 'ok';
      case 'under': return r.gaps.some(g => g.under > 0);
      case 'over': return r.gaps.some(g => g.over > 0);
      case 'assets': return (r.a?.assetUnder ?? 0) > 0;
      case 'join': return (r.o?.joinPending ?? 0) > 0;
      case 'punches': return (r.o?.openPunches ?? 0) > 0;
      case 'tos': return (r.o?.pendingTOs ?? 0) > 0;
      case 'ext': return (r.o?.extPending ?? 0) > 0;
      case 'late': return (r.o?.late ?? 0) > 0;
      case 'requests': return r.openReqs.length > 0;
      default: return true;
    }
  };
  const visible = rows.filter(match);
  const pl = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const chips: { key: FilterKey; n: number; text: string; sev: Severity }[] = [
    { key: 'under', n: totals.under, text: `${pl(totals.under, 'location')} under personnel`, sev: 'amber' },
    { key: 'over', n: totals.over, text: `${totals.over} over authorization`, sev: 'red' },
    { key: 'assets', n: totals.assets, text: `${pl(totals.assets, 'asset')} under`, sev: 'amber' },
    { key: 'requests', n: totals.requests, text: `${pl(totals.requests, 'field request')} open`, sev: 'amber' },
    { key: 'join', n: totals.join, text: `${pl(totals.join, 'join request')} pending`, sev: 'amber' },
    { key: 'tos', n: totals.tos, text: `${totals.tos} TO awaiting acceptance`, sev: 'amber' },
    { key: 'ext', n: totals.ext, text: `${pl(totals.ext, 'shift extension')} pending`, sev: 'amber' },
    { key: 'late', n: totals.late, text: `${totals.late} late today`, sev: 'amber' },
    { key: 'punches', n: totals.punches, text: `${pl(totals.punches, 'open punch')}`.replace('punchs', 'punches'), sev: 'ok' },
  ];
  const toggle = (k: FilterKey) => setFilter(f => (f === k ? null : k));

  const StaffCell = ({ r }: { r: (typeof rows)[number] }) => (
    <Tooltip><TooltipTrigger asChild>
      <span className="inline-flex items-center gap-1.5 cursor-default">
        <span className="tabular-nums font-semibold">{r.actual}/{r.authorized}</span>{r.pending > 0 && <span className="text-xs text-warning" title="Approved, onboarding not finished">+{r.pending} pending</span>}
        {r.worst.label && <Badge variant="outline" className={cn('px-1.5 py-0 text-[10px] font-semibold', tone[r.worst.severity])}>{r.worst.label}</Badge>}
      </span>
    </TooltipTrigger><TooltipContent>
      {r.gaps.length ? r.gaps.map(g => <div key={g.role} className="tabular-nums">{g.role}: {g.actual}/{g.authorized}{g.over ? ` · ${g.over} over` : g.under ? ` · ${g.under} under` : ''}</div>) : 'No authorized positions'}
      <div className="text-muted-foreground mt-1">{r.a ? 'Authorized by accepted task orders' : 'From location requirements'}</div>
    </TooltipContent></Tooltip>
  );
  const AssetCell = ({ r }: { r: (typeof rows)[number] }) => !r.a || (r.a.assets === 0 && r.a.actualAssets === 0) ? <span className="text-muted-foreground">—</span> : (
    <span className={cn('tabular-nums', r.a.assetOver ? 'text-destructive' : r.a.assetUnder ? 'text-warning' : 'text-success')}>
      {r.a.actualAssets}/{r.a.assets}{r.a.assetOver ? ` · ${r.a.assetOver} over` : r.a.assetUnder ? ` · ${r.a.assetUnder} under` : ''}
    </span>
  );
  const TodayCell = ({ r }: { r: (typeof rows)[number] }) => (
    <span className="inline-flex gap-2 text-xs tabular-nums">
      <span className="text-success" title="On site now">● {r.o?.onSite ?? 0}</span>
      <span className="text-muted-foreground" title="Not checked in today">○ {r.notChecked}</span>
      {(r.o?.late ?? 0) > 0 && <span className="text-destructive" title="Late today">{r.o?.late} late</span>}
    </span>
  );
  const OpenItems = ({ r }: { r: (typeof rows)[number] }) => {
    const o = r.o; const items: [number, string, string][] = [
      [r.openReqs.filter(q => q.status === 'open').length, 'req', 'Open field requests'], [o?.joinPending ?? 0, 'join', 'Pending join requests'],
      [o?.openPunches ?? 0, 'open', 'Open punches'], [o?.pendingTOs ?? 0, 'TO', 'Customer task orders awaiting acceptance'], [o?.extPending ?? 0, 'ext', 'Shift-extension requests'],
    ];
    const shown = items.filter(i => i[0] > 0);
    return shown.length ? <span className="inline-flex flex-wrap gap-1">{shown.map(([n, t, title]) => <Badge key={t} variant="outline" title={title} className={cn('px-1.5 py-0 text-[10px] whitespace-nowrap', t !== 'open' && tone.amber)}>{n} {t}</Badge>)}</span> : <span className="text-muted-foreground">—</span>;
  };
  const NextCell = ({ r }: { r: (typeof rows)[number] }) => {
    const n = r.o?.next; if (!n) return <span className="text-muted-foreground md:inline hidden">—</span>;
    const pos = n.labels.filter(x => x.line_kind === 'position').sort((a, b) => a.label.localeCompare(b.label));
    return <span className="text-xs" title={n.labels.map(x => `${x.label}: ${x.authorized}`).join('\n')}>
      <span className="font-semibold text-warning">{KIND_SHORT[n.kind] ?? n.kind} {formatLocalDate(n.date, 'MM/dd')}</span> → <span className="tabular-nums">{pos.map(x => x.authorized).join('/') || '0'}</span>
    </span>;
  };
  const Dates = ({ l }: { l: ProjectLocation }) => <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">{l.mobe_date ? formatLocalDate(l.mobe_date, 'M/d') : '—'} → {l.demobe_date ? formatLocalDate(l.demobe_date, 'M/d') : '—'}</span>;
  const Last = ({ r }: { r: (typeof rows)[number] }) => <span className="text-xs text-muted-foreground whitespace-nowrap">{r.o?.lastActivity ? formatDistanceToNowStrict(new Date(r.o.lastActivity), { addSuffix: true }) : '—'}</span>;
  const NameCell = ({ r }: { r: (typeof rows)[number] }) => (
    <div className="flex items-center gap-1.5 min-w-0">
      <span className={cn('h-2 w-2 rounded-full shrink-0', r.severity === 'red' ? 'bg-destructive' : r.severity === 'amber' ? 'bg-warning' : 'bg-success')} aria-label={r.severity === 'ok' ? 'OK' : 'Needs attention'} />
      <Link to={locationHref(projectId, r.l.id)} onClick={e => e.stopPropagation()} className="font-semibold truncate hover:underline hover:text-primary">{r.l.name}</Link>
    </div>
  );
  const ReqButton = ({ r }: { r: (typeof rows)[number] }) => (
    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={e => { e.stopPropagation(); setReqFor(r.l); }} aria-label={`Field requests for ${r.l.name}`}>
      <Inbox className="h-3.5 w-3.5 mr-1" />{r.openReqs.length || ''}
    </Button>
  );

  type LocationRow = typeof rows[number] & { id: string };
  const columns: EnhancedColumn<LocationRow>[] = [
    { key: 'name', header: 'Location', width: 240, render: r => <NameCell r={r} /> },
    {key:'perDiem',header:'Per diem',width:260,defaultHidden:true,getValue:r=>perDiemText(r.l,canWrite,perDiemCounts[r.l.id],true),render:r=><span className="text-sm">{perDiemText(r.l,canWrite,perDiemCounts[r.l.id],true)}</span>},
    { key: 'project_number', header: 'Project #', width: 120, defaultHidden: true, getValue: r => r.l.project_number ?? '' },
    { key: 'status', header: 'Status', width: 110, defaultHidden: true, getValue: r => r.l.status, render: r => <StatusPill value={r.l.status === 'active' ? 'active' : r.l.status === 'closed' ? 'closed' : 'inactive'} /> },
    { key: 'geofence', header: 'Geofence', width: 110, defaultHidden: true, getValue: r => r.l.lat != null && r.l.lng != null ? 'Yes' : 'No', render: r => r.l.lat != null && r.l.lng != null ? <span className="inline-flex items-center gap-1 text-success"><MapPin className="h-3.5 w-3.5" />Yes</span> : <span className="inline-flex items-center gap-1 text-muted-foreground"><MapPinOff className="h-3.5 w-3.5" />No</span> },
    { key: 'staffed', header: 'Present / Auth', width: 150, getValue: r => r.actual, render: r => <StaffCell r={r} /> },
    { key: 'today', header: 'Today', getValue: r => r.o?.onSite ?? 0, render: r => <TodayCell r={r} /> },
    { key: 'assets', header: 'Assets', getValue: r => r.a?.actualAssets ?? 0, render: r => <AssetCell r={r} /> },
    { key: 'open', header: 'Open items', getValue: r => r.openReqs.length + (r.o?.joinPending ?? 0) + (r.o?.openPunches ?? 0) + (r.o?.pendingTOs ?? 0) + (r.o?.extPending ?? 0), render: r => <OpenItems r={r} /> },
    { key: 'upcoming', header: 'Upcoming', getValue: r => r.o?.next?.date ?? '', render: r => <NextCell r={r} /> },
    { key: 'dates', header: 'Mobe → Demobe', defaultHidden: true, getValue: r => [r.l.mobe_date, r.l.demobe_date].filter(Boolean).join(' → '), render: r => <Dates l={r.l} /> },
    { key: 'poc', header: 'POC', defaultHidden: true, getValue: r => [r.l.poc_name, r.l.poc_phone].filter(Boolean).join(' · ') },
    { key: 'activity', header: 'Last activity', defaultHidden: true, getValue: r => r.o?.lastActivity ?? '', render: r => <Last r={r} /> },
    { key: 'actions', header: 'Actions', noExport: true, sortable: false, filterable: false, render: r => <ReqButton r={r} /> },
  ];

  const openRequests = (reqs.data ?? []).filter(r => r.status === 'open' && locations.find(l => l.id === r.location_id)?.status !== 'closed');
  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-3 min-[1180px]:space-y-2">
        <div className="min-[1180px]:flex min-[1180px]:items-center min-[1180px]:gap-3">
        <div className="rounded-lg border bg-card p-2.5 space-y-2 min-[1180px]:rounded-none min-[1180px]:border-x-0 min-[1180px]:p-2 min-[1180px]:min-w-0 min-[1180px]:flex-1" aria-label="Needs across locations">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold mr-1"><Users className="h-3.5 w-3.5 text-primary" />{totals.crew} crew · {pl(live.length, 'location')}</span>
            {chips.filter(c => c.n > 0).map(c => (
              <button key={c.key} type="button" onClick={() => toggle(c.key)} aria-pressed={filter === c.key}
                className={cn('rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors', c.sev === 'ok' ? 'text-foreground' : tone[c.sev], filter === c.key && 'ring-2 ring-primary')}>{c.text}</button>
            ))}
            {blocks > 0 && <Link to={`/projects/${projectId}?tab=financials`} className={cn('border px-2.5 py-0.5 text-xs font-medium', tone.amber)}>{pl(blocks, 'reconciliation block')}</Link>}
            {insuranceDue.length > 0 && <Tooltip><TooltipTrigger asChild><Link to={locationHref(projectId, insuranceDue[0].location_id || locations[0]?.id || '', 'assets')} className={cn('rounded-full border px-2.5 py-0.5 text-xs font-medium', tone.amber)}>{pl(insuranceDue.length, 'asset')} · insurance expiring ≤30d</Link></TooltipTrigger>
              <TooltipContent>{insuranceDue.map(r => `${r.assets?.label} — ${r.assets?.insurance_expires_on}`).join(' · ')}</TooltipContent></Tooltip>}
            {chips.every(c => c.n === 0) && blocks === 0 && insuranceDue.length === 0 && <span className="text-xs text-success">All locations on track</span>}
          </div>
          {canWrite && openRequests.length > 0 && (
            <details className="location-request-summary text-xs"><summary className="hidden min-[1180px]:block cursor-pointer">Open requests ({openRequests.length})</summary><ul className="divide-y border-t pt-1 min-[1180px]:max-h-40 min-[1180px]:overflow-auto">
              {openRequests.slice(0, 5).map(q => {
                const loc = locations.find(l => l.id === q.location_id);
                return <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs">
                  <span className="min-w-0"><Badge variant="outline" className="mr-1.5 px-1.5 py-0 text-[10px]">{KIND_LABEL[q.kind]}</Badge><span className="font-medium">{q.qty} × {q.label || KIND_LABEL[q.kind]}</span> <span className="text-muted-foreground">· {loc?.name}{q.note ? ` · ${q.note}` : ''}</span></span>
                  <RequestActions r={q} compact />
                </li>;
              })}
            </ul></details>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-[1180px]:shrink-0">
          <Button size="sm" variant={filter === 'attention' ? 'secondary' : 'outline'} className="h-7 px-2 text-xs" onClick={() => toggle('attention')} aria-pressed={filter === 'attention'}>Needs attention ({totals.attention})</Button>
          {filter && filter !== 'attention' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setFilter(null)}>Clear filter</Button>}
          <span className="text-xs text-muted-foreground ml-auto">{visible.length} shown</span>
        </div>

        </div>
        <EnhancedDataTable fillViewport tableId={`locations-command2:${projectId}`} data={visible.map(r => ({ ...r, id: r.l.id }))} columns={columns}
          quickFilters={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]} quickFilter={status} onQuickFilterChange={v => setStatus(v as typeof status)}
          rowHref={r => locationHref(projectId, r.l.id)} exportName="locations" attention={r => r.severity !== 'ok' ? 'Needs attention' : null} emptyText="No locations match." />

        {closedRows.length > 0 && <div className="border rounded-md" aria-label="Closed locations">
          <button type="button" className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium" aria-expanded={showClosed} onClick={() => setShowClosed(v => !v)}>
            <span>Closed <span className="text-muted-foreground font-normal">({closedRows.length})</span></span><span className="text-xs text-muted-foreground">{showClosed ? 'Hide' : 'Show'}</span></button>
          {showClosed && <ul className="divide-y border-t max-h-40 overflow-auto">{closedRows.map(r => <li key={r.l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-sm text-muted-foreground">
            <Link to={locationHref(projectId, r.l.id)} className="hover:underline hover:text-primary">{r.l.name}</Link>
            <span className="text-xs">{perDiemText(r.l,canWrite,perDiemCounts[r.l.id],true)}</span>
            <span className="text-xs">Closed{r.l.closeout_date ? ` ${r.l.closeout_date}` : ''} · <Dates l={r.l} /></span></li>)}</ul>}
        </div>}
      </div>
      {reqFor && <FieldRequestsDialog open onOpenChange={v => { if (!v) setReqFor(null); }} locationId={reqFor.id} locationName={reqFor.name} canAct={canWrite} />}
    </TooltipProvider>
  );
}
