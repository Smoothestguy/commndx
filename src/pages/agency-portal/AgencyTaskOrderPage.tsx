import { useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SignatureCanvas, type SignatureCanvasHandle } from '@/components/documents/SignatureCanvas';
import type { AgencyOutlet } from '@/components/agency-portal/AgencyShell';
import { AgencyTermsView } from '@/components/agency-portal/AgencyTermsView';
import { AgencyWorkersCard } from '@/components/agency-portal/AgencyWorkersCard';
import { AgencyHoursCard } from '@/components/agency-portal/AgencyHoursCard';
import { useAcceptAgencyTerms, useAgencyPortalTaskOrders } from '@/hooks/useAgencyPortal';
import { canOpen } from '@/lib/agencyAccounts';

/** One task order as issued, with the acceptance step for the agency admin. */
export default function AgencyTaskOrderPage() {
  const { id } = useParams();
  const { me } = useOutletContext<AgencyOutlet>();
  const orders = useAgencyPortalTaskOrders();
  const accept = useAcceptAgencyTerms();
  const pad = useRef<SignatureCanvasHandle>(null);
  const [name, setName] = useState(me.full_name), [title, setTitle] = useState(''), [agree, setAgree] = useState(false), [ink, setInk] = useState(false);
  const back = <Link to="/vendor/agency" className="inline-flex min-h-10 items-center text-sm text-primary underline-offset-4 hover:underline"><ArrowLeft className="mr-1 h-4 w-4" aria-hidden />All task orders</Link>;
  if (orders.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (orders.isError) return <div className="space-y-3">{back}<p role="alert" className="text-sm text-destructive">Could not load this task order. Reload to try again.</p></div>;
  const o = orders.data?.find((x) => x.id === id);
  if (!o) return <div className="space-y-3">{back}<p role="alert" className="text-sm">This task order was not found.</p></div>;
  const missing = o.company_documents.filter((d) => !d.on_file);
  const canSubmit = agree && ink && name.trim().length >= 2 && title.trim().length >= 2 && !accept.isPending;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const signature = pad.current?.toDataURL() ?? '';
    accept.mutate({ id: o.id, version: o.version, sha256: o.sha256, name: name.trim(), title: title.trim(), signature },
      { onSuccess: () => toast.success('Task order signed'), onError: (err) => toast.error((err as Error).message) });
  };
  return (
    <div className="space-y-6">
      {back}
      <div>
        <h1 className="break-words text-2xl font-semibold">{o.terms.number} · {o.terms.title}</h1>
        <p className="text-sm text-muted-foreground">Version {o.version}, issued {new Date(o.issued_at).toLocaleDateString()}</p>
      </div>
      {o.status !== 'closed' && !o.needs_acceptance && o.accepted && (
        <p className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm" data-testid="agency-accepted"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
          Signed by {o.accepted.name}, {o.accepted.title}, on {new Date(o.accepted.at).toLocaleString()}.</p>
      )}
      {o.status === 'closed' && <p className="rounded-md border p-3 text-sm">This task order is closed.</p>}
      <Card><CardContent className="p-4 sm:p-6"><AgencyTermsView terms={o.terms} /></CardContent></Card>

      {o.company_documents.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-lg">Company documents</CardTitle><CardDescription>Send missing documents to your Fairfield Response Group contact.</CardDescription></CardHeader>
          <CardContent><ul className="divide-y rounded-md border" data-testid="agency-docs">{o.company_documents.map((d) => (
            <li key={d.key} className="flex items-center justify-between gap-3 p-3 text-sm"><span className="min-w-0 break-words">{d.label}</span>
              <span className={d.on_file ? 'shrink-0 font-medium' : 'shrink-0 font-medium text-destructive'}>{d.on_file ? 'On file' : 'Missing'}</span></li>
          ))}</ul>{missing.length === 0 && <p className="mt-2 text-sm text-muted-foreground">All required documents are on file.</p>}</CardContent>
        </Card>
      )}

      {canOpen(me.role, 'hours') && <><AgencyWorkersCard taskOrderId={o.id} /><AgencyHoursCard taskOrderId={o.id} /></>}

      {o.status !== 'closed' && o.needs_acceptance && (
        <Card data-testid="agency-accept">
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><CircleAlert className="h-5 w-5" aria-hidden />Sign this task order</CardTitle>
            <CardDescription>{o.accepted ? `Version ${o.accepted.version} was signed earlier. This updated version is unsigned.` : 'This task order is the agreement. It is unsigned. Signing is optional for now and does not hold anything up.'}</CardDescription></CardHeader>
          <CardContent>
            {me.role !== 'agency_admin' ? <p className="text-sm">Only your agency admin can sign.</p> : (
              <form className="space-y-4" onSubmit={submit}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1"><Label htmlFor="accept-name">Your full name</Label><Input id="accept-name" value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} /></div>
                  <div className="space-y-1"><Label htmlFor="accept-title">Your title</Label><Input id="accept-title" value={title} maxLength={120} required placeholder="e.g. Owner" onChange={(e) => setTitle(e.target.value)} /></div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between"><Label>Signature</Label><Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={() => pad.current?.clear()}>Clear</Button></div>
                  <SignatureCanvas ref={pad} onInkChange={setInk} resetKey={`${o.id}:${o.version}`} className="h-40 w-full touch-none rounded-md border bg-white" />
                </div>
                <div className="flex items-start gap-2">
                  <Checkbox id="accept-agree" checked={agree} onCheckedChange={(v) => setAgree(v === true)} className="mt-1" />
                  <Label htmlFor="accept-agree" className="font-normal leading-snug">I am authorized to sign for {me.agency_name}, and I accept the rates and requirements of version {o.version} shown above.</Label>
                </div>
                <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={!canSubmit}>{accept.isPending ? 'Saving…' : 'Sign task order'}</Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
