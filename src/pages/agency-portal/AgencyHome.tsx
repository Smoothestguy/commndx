import { Link, useOutletContext } from 'react-router-dom';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AgencyOutlet } from '@/components/agency-portal/AgencyShell';
import { useAgencyPortalTaskOrders, useAgencyPortalUsers } from '@/hooks/useAgencyPortal';
import { formatLocalDate } from '@/lib/dateUtils';

const ROLE: Record<string, string> = { agency_admin: 'Agency admin', agency_coordinator: 'Coordinator' };

/** Agency portal home: the task orders issued to this agency, what is still needed, and who has access. */
export default function AgencyHome() {
  const { me } = useOutletContext<AgencyOutlet>();
  const orders = useAgencyPortalTaskOrders();
  const users = useAgencyPortalUsers(me.role === 'agency_admin');
  return (
    <div className="space-y-6">
      <section aria-label="Task orders" className="space-y-3">
        <h1 className="text-2xl font-semibold">Task orders</h1>
        {orders.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : orders.isError ? <p role="alert" className="text-sm text-destructive">Could not load your task orders. Reload to try again.</p>
          : !orders.data?.length ? <Card><CardContent className="p-6 text-sm text-muted-foreground">No task orders have been issued to your agency yet. They appear here when Fairfield Response Group sends one.</CardContent></Card>
          : <ul className="grid gap-3 md:grid-cols-2">{orders.data.map((o) => {
            const missing = o.company_documents.filter((d) => !d.on_file);
            return (
              <li key={o.id}>
                <Link to={`/vendor/agency/task-orders/${o.id}`} className="block rounded-lg border p-4 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="agency-order-card">
                  <p className="break-words font-medium">{o.terms.number} · {o.terms.title}</p>
                  <p className="break-words text-sm text-muted-foreground">{[o.terms.site.name, o.terms.start_date ? formatLocalDate(o.terms.start_date) : null, `${o.terms.positions.reduce((n, p) => n + p.headcount, 0)} people`].filter(Boolean).join(' · ')}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {o.status === 'closed' ? <Badge variant="secondary">Closed</Badge>
                      : o.needs_acceptance ? <Badge variant="destructive"><CircleAlert className="mr-1 h-3 w-3" aria-hidden />{o.accepted ? `Updated terms (v${o.version}) need acceptance` : 'Terms need acceptance'}</Badge>
                      : <Badge><CheckCircle2 className="mr-1 h-3 w-3" aria-hidden />Terms accepted (v{o.version})</Badge>}
                    {missing.length > 0 && <Badge variant="outline">Documents missing: {missing.length}</Badge>}
                  </div>
                </Link>
              </li>
            );
          })}</ul>}
      </section>

      {me.role === 'agency_admin' && (
        <Card>
          <CardHeader><CardTitle className="text-lg">People with portal access</CardTitle><CardDescription>Fairfield Response Group adds and removes access. Ask your contact to change this list.</CardDescription></CardHeader>
          <CardContent>
            {users.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : users.isError ? <p role="alert" className="text-sm text-destructive">Could not load the list.</p>
              : <ul className="divide-y rounded-md border" data-testid="agency-portal-users">{(users.data ?? []).map((u) => (
                <li key={u.email} className="p-3 text-sm"><div className="break-words font-medium">{u.full_name} <Badge variant="outline" className="ml-1">{ROLE[u.role] ?? u.role}</Badge></div>
                  <p className="break-all text-muted-foreground">{u.email}{u.status === 'invited' ? ' · has not signed in yet' : ''}</p></li>
              ))}</ul>}
          </CardContent>
        </Card>
      )}
      <p className="text-sm text-muted-foreground">Team, proposals, hours and invoices will appear here as they are switched on.</p>
    </div>
  );
}
