import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { InvoiceTracker, TrackerWeeks } from '@/components/agency-portal/InvoiceTracker';
import { useAgencyTrackerPortal } from '@/hooks/useAgencyPortal';

/** Agency portal: published weeks to review and the invoice tracker (approval and payment status). Fairfield Response Group records the payments. */
export default function AgencyInvoices() {
  const q = useAgencyTrackerPortal();
  const navigate = useNavigate();
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold">Invoices</h1>
        <p className="text-sm text-muted-foreground">Review each published week, submit its invoice, and follow approval and payment here.</p></div>
      {q.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" />
        : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Could not load your invoices. <Button variant="link" className="h-auto p-0" onClick={() => void q.refetch()}>Try again</Button></p>
        : <>
          <Card>
            <CardHeader><CardTitle className="text-lg">Weekly time</CardTitle><CardDescription>Weeks Fairfield Response Group published for your people, per task order and site.</CardDescription></CardHeader>
            <CardContent><TrackerWeeks weeks={q.data.weeks} openLabel="Open week" onOpen={(w) => navigate(`/vendor/agency/task-orders/${w.task_order_id}?week=${w.week_start}`)} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">Invoice tracker</CardTitle><CardDescription>Fairfield Response Group records payments; you see the status and history.</CardDescription></CardHeader>
            <CardContent><InvoiceTracker invoices={q.data.invoices} weeks={q.data.weeks} side="agency" /></CardContent>
          </Card>
        </>}
    </div>
  );
}
