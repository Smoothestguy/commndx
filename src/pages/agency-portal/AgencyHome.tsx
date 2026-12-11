import { Link, useOutletContext } from 'react-router-dom';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import type { AgencyOutlet } from '@/components/agency-portal/AgencyShell';
import { AgencyAccountsCard } from '@/components/agency-portal/AgencyAccountsCard';
import { useAgencyPortalTaskOrders } from '@/hooks/useAgencyPortal';
import { canOpen } from '@/lib/agencyAccounts';
import { formatLocalDate } from '@/lib/dateUtils';


/** Agency portal home: the task orders issued to this agency, what is still needed, and who has access. */
export default function AgencyHome() {
  const { me } = useOutletContext<AgencyOutlet>();
  const orders = useAgencyPortalTaskOrders();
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
                      : o.needs_acceptance ? <Badge variant="outline"><CircleAlert className="mr-1 h-3 w-3" aria-hidden />{o.accepted ? `Updated (v${o.version}), unsigned` : 'Unsigned'}</Badge>
                      : <Badge><CheckCircle2 className="mr-1 h-3 w-3" aria-hidden />Signed (v{o.version})</Badge>}
                    {missing.length > 0 && <Badge variant="outline">Documents missing: {missing.length}</Badge>}
                  </div>
                </Link>
              </li>
            );
          })}</ul>}
      </section>

      {canOpen(me.role, 'accounts') && <AgencyAccountsCard />}
    </div>
  );
}
