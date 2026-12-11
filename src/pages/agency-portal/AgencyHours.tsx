import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Loader2, MapPin } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Attendance, Missing, type HoursSource, type Loc } from '@/pages/customer-ops/CustomerOps';
import { CHECKIN_LABEL } from '@/lib/agencyTaskOrder';

// Agency hours: the same Attendance and Missing signatures screens the customer account uses, fed by the
// agency-scoped, hours-only functions (own people only, no clock times, no dollars).
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase.rpc as any)(fn, args);
const SOURCE: HoursSource = { attendanceRpc: 'agency_ops_attendance', hoursOnly: true };
type RosterRow = { personnel_id: string; first_name: string; last_name: string; role_label: string | null; roster: 'active' | 'pending' | 'off' | null; checkin: string | null; arrived_today: boolean };
const ROSTER_LABEL = { active: 'Active on the roster', pending: 'Pending requirements', off: 'Not on the roster now' } as const;

export default function AgencyHours() {
  const [params, setParams] = useSearchParams();
  const locs = useQuery({ queryKey: ['agency-ops-locations'], queryFn: async () => { const { data, error } = await rpc('agency_ops_locations'); if (error) throw error; return (data ?? []) as Loc[]; } });
  const loc = locs.data?.find((l) => l.location_id === params.get('location')) ?? null;
  const pick = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('location', id); else { n.delete('location'); n.delete('tab'); } setParams(n); };
  const tab = params.get('tab') ?? 'attendance';
  const setTab = (t: string) => { const n = new URLSearchParams(params); n.set('tab', t); setParams(n, { replace: true }); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold">{loc ? loc.location_name : 'Hours & timesheets'}</h1>
          <p className="text-sm text-muted-foreground">{loc ? loc.project_name : "Your people's daily hours and timesheet signatures at each site. Hours only."}</p>
        </div>
        {loc && <Button variant="outline" className="min-h-11" onClick={() => pick(null)}>All sites</Button>}
      </div>
      {locs.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" />
        : locs.isError ? <p role="alert" className="text-sm text-destructive">Could not load your sites. <Button variant="link" className="h-auto p-0" onClick={() => void locs.refetch()}>Try again</Button></p>
        : loc ? (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="w-full justify-start overflow-x-auto">
              <TabsTrigger value="attendance">Attendance</TabsTrigger>
              <TabsTrigger value="missing">Missing signatures</TabsTrigger>
              <TabsTrigger value="roster">Roster</TabsTrigger>
            </TabsList>
            <TabsContent value="attendance"><Attendance loc={loc} tz={loc.timezone || 'America/Chicago'} source={SOURCE} /></TabsContent>
            <TabsContent value="missing"><Missing loc={loc} tz={loc.timezone || 'America/Chicago'} source={SOURCE} /></TabsContent>
            <TabsContent value="roster"><Roster loc={loc} /></TabsContent>
          </Tabs>
        ) : !locs.data?.length ? <p className="rounded-md border p-4 text-sm text-muted-foreground">None of your people are on a site roster yet. Sites appear here once Fairfield Response Group places someone from your team.</p>
        : <div className="grid gap-3 sm:grid-cols-2" data-testid="agency-sites">
            {locs.data.map((l) => (
              <button key={l.location_id} type="button" onClick={() => pick(l.location_id)} className="min-h-11 rounded-lg border bg-card p-4 text-left transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-medium">{l.location_name}</p>
                  {l.status === 'closed' ? <Badge variant="secondary">Closed</Badge> : <Badge variant="outline">{l.active_count} of yours active</Badge>}
                </div>
                <p className="mt-1 break-words text-sm text-muted-foreground">{l.project_name}</p>
                {(l.city || l.state) && <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" aria-hidden />{[l.city, l.state].filter(Boolean).join(', ')}</p>}
              </button>
            ))}
          </div>}
    </div>
  );
}

/** Read-only: the agency's own people at this site. Changes go through proposals and unassign requests. */
function Roster({ loc }: { loc: Loc }) {
  const q = useQuery({ queryKey: ['agency-ops-roster', loc.location_id], queryFn: async () => { const { data, error } = await rpc('agency_ops_roster', { _location: loc.location_id }); if (error) throw error; return (data ?? []) as RosterRow[]; } });
  if (q.isLoading) return <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">Could not load the roster.</p>;
  if (!q.data?.length) return <p className="text-sm text-muted-foreground">None of your people are on this site.</p>;
  return (
    <ul className="divide-y rounded-lg border bg-card" data-testid="agency-ops-roster">
      {q.data.map((p) => (
        <li key={p.personnel_id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
          <div className="min-w-0"><p className="break-words font-medium">{p.first_name} {p.last_name}</p>{p.role_label && <p className="text-xs text-muted-foreground">{p.role_label}</p>}</div>
          <div className="flex flex-wrap items-center gap-2">
            {p.arrived_today && <Badge variant="outline">Arrived today</Badge>}
            {p.checkin && <Badge variant="outline" className="font-normal">{CHECKIN_LABEL[p.checkin] ?? p.checkin}</Badge>}
            <Badge variant={p.roster === 'active' ? 'default' : 'secondary'} className="font-normal">{ROSTER_LABEL[p.roster ?? 'off']}</Badge>
          </div>
        </li>
      ))}
    </ul>
  );
}
