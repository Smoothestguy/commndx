import { useNavigate, useOutletContext } from 'react-router-dom';
import type { AgencyOutlet } from '@/components/agency-portal/AgencyShell';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { InvoiceTracker, TrackerWeeks } from '@/components/agency-portal/InvoiceTracker';
import { useAgencyTrackerPortal } from '@/hooks/useAgencyPortal';

/** Agency portal: the weeks Fairfield finished and the statements it created, with approval and payment status. View and download only. */
export default function AgencyInvoices() {
  const q = useAgencyTrackerPortal();
  const navigate = useNavigate();
  const { me } = useOutletContext<AgencyOutlet>();
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold">Statements</h1>
        <p className="text-sm text-muted-foreground">Fairfield Response Group creates one statement per week from the hours it approved. View and download each one, and follow approval and payment here.</p></div>
      {q.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" />
        : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Could not load your statements. <Button variant="link" className="h-auto p-0" onClick={() => void q.refetch()}>Try again</Button></p>
        : <>
          <Card>
            <CardHeader><CardTitle className="text-lg">Weekly time</CardTitle><CardDescription>Weeks Fairfield Response Group finished for your people, per task order and site. Open a week to see the hours or ask about them.</CardDescription></CardHeader>
            <CardContent><TrackerWeeks weeks={q.data.weeks} openLabel="Open week" onOpen={(w) => navigate(`/vendor/agency/task-orders/${w.task_order_id}?week=${w.week_start}`)} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">Statements and payments</CardTitle><CardDescription>Fairfield Response Group records payments; you see the status and history.</CardDescription></CardHeader>
            <CardContent><InvoiceTracker invoices={q.data.invoices} weeks={q.data.weeks} side="agency" agencyName={me.agency_name} /></CardContent>
          </Card>
        </>}
    </div>
  );
}
