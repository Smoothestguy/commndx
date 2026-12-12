import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useAgencyMe, useAgencySettings, type AgencyMe } from '@/hooks/useAgencyPortal';
import { AGENCY_ROLE, canOpen, type AgencyArea } from '@/lib/agencyAccounts';

export type AgencyOutlet = { me: AgencyMe };
const NAV: [string, string, AgencyArea][] = [['/vendor/agency', 'Task orders', 'task_orders'], ['/vendor/agency/team', 'Team', 'team'], ['/vendor/agency/hours', 'Hours & timesheets', 'hours'],
  ['/vendor/agency/invoices', 'Statements', 'invoices'], ['/vendor/agency/settings', 'Settings', 'settings']];

/** Guard and frame for the agency portal: only an active agency portal account gets past it. The agency's own name and logo lead. */
export function AgencyShell() {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const me = useAgencyMe(user?.id);
  const brand = useAgencySettings(undefined, !!me.data);
  const logo = brand.data?.logo_url ?? me.data?.logo_url ?? null;
  if (loading || (user && me.isLoading)) return <div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Loading" /></div>;
  if (!user) return <Navigate to="/vendor/agency/login" replace />;
  const out = async () => { await signOut(); navigate('/vendor/agency/login', { replace: true }); };
  if (me.isError || !me.data) return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center" role="alert">
      <h1 className="text-xl font-semibold">{me.isError ? "We can't reach the server right now" : 'No agency portal access'}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{me.isError ? 'Try again in a moment.' : 'This account is not linked to a staffing agency. Ask your Fairfield Response Group contact to add you.'}</p>
      {me.isError ? <Button className="min-h-11" onClick={() => me.refetch()}>Try again</Button> : <Button variant="outline" className="min-h-11" onClick={out}>Sign out</Button>}
    </main>
  );
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            {logo && <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded bg-white object-contain" data-testid="agency-logo" />}
            <div className="min-w-0">
              <p className="break-words text-lg font-semibold leading-tight" data-testid="agency-name">{me.data.agency_name}</p>
              <p className="text-xs text-muted-foreground">Staffing agency portal for Fairfield Response Group</p>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <p className="min-w-0 text-right text-sm leading-tight"><span className="block break-words">{me.data.full_name}</span><span className="text-xs text-muted-foreground">{AGENCY_ROLE[me.data.role]}</span></p>
            <Button variant="outline" size="sm" className="min-h-10 shrink-0" onClick={out}><LogOut className="mr-1 h-4 w-4" aria-hidden />Sign out</Button>
          </div>
        </div>
        <nav aria-label="Agency portal" className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pb-2">
          {NAV.filter(([, , area]) => canOpen(me.data!.role, area)).map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/vendor/agency'} className={({ isActive }) => `inline-flex min-h-10 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium ${isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        {canOpen(me.data.role, NAV.find(([to]) => to !== '/vendor/agency' && pathname.startsWith(to))?.[2] ?? 'task_orders')
          ? <Outlet context={{ me: me.data } satisfies AgencyOutlet} />
          : <p role="alert" className="rounded-md border p-4 text-sm" data-testid="agency-role-block">This part of the portal is not available for your role ({AGENCY_ROLE[me.data.role]}). Ask your agency admin if you need it.</p>}
      </main>
    </div>
  );
}
