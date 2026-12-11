import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAgencyProposalAction, useAgencyProposalsPortal } from '@/hooks/useAgencyPortal';
import { missingReqs, proposalLabel, REQ_HOW } from '@/lib/agencyTaskOrder';

/** The agency puts its own workers on a position of this task order and follows each proposal. */
export function AgencyWorkersCard({ taskOrderId }: { taskOrderId: string }) {
  const q = useAgencyProposalsPortal(taskOrderId);
  const act = useAgencyProposalAction(taskOrderId);
  const [position, setPosition] = useState(''), [person, setPerson] = useState(''), [attested, setAttested] = useState<string[]>([]);
  const [asking, setAsking] = useState<{ id: string; note: string } | null>(null);
  const fail = (e: unknown) => toast.error((e as Error).message);
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading workers…</p>;
  if (q.isError || !q.data) return <p role="alert" className="text-sm text-destructive">Could not load the workers on this task order. Reload to try again.</p>;
  const d = q.data;
  const open = d.positions.filter((p) => p.filled < p.headcount);
  const confirmable = d.worker_requirements.filter((r) => r.key !== 'gov_id');
  const live = d.proposals.filter((p) => p.status === 'proposed' || p.status === 'approved');
  const past = d.proposals.filter((p) => p.status !== 'proposed' && p.status !== 'approved');
  const propose = (e: React.FormEvent) => {
    e.preventDefault();
    act.mutate({ kind: 'propose', position, personnel: person, attested }, { onSuccess: () => { toast.success('Proposed. Fairfield Response Group will review.'); setPerson(''); setAttested([]); }, onError: fail });
  };
  return (
    <Card data-testid="agency-workers">
      <CardHeader><CardTitle className="text-lg">Workers</CardTitle>
        <CardDescription>Put people from your team on a position. Fairfield Response Group approves each one before they go on the site roster.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <ul className="flex flex-wrap gap-2" data-testid="agency-position-fill">{d.positions.map((p) => <li key={p.label}><Badge variant="outline" className="whitespace-normal text-left">{p.label}: {p.filled} of {p.headcount}</Badge></li>)}</ul>

        {d.blocked === 'closed' ? <p className="rounded-md border p-3 text-sm">This task order is closed. Nobody new can be proposed.</p>
          : d.blocked === 'unsigned' ? <p className="rounded-md border p-3 text-sm" data-testid="agency-propose-blocked">Your agency admin must sign the current version of this task order before anyone can be proposed. See "Sign this task order" above.</p>
          : d.blocked === 'documents' ? <p className="rounded-md border p-3 text-sm" data-testid="agency-propose-blocked">Your company documents must be on file before you can propose workers. See Company documents above.</p>
          : !open.length ? <p className="rounded-md border p-3 text-sm">Every position is full.</p>
          : !d.team.length ? <p className="rounded-md border p-3 text-sm">Everyone on your team is already on this task order. Add more people on the Team page.</p>
          : (
            <form className="space-y-3 rounded-md border p-3" onSubmit={propose}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="prop-person">Worker</Label>
                  <Select value={person} onValueChange={setPerson}><SelectTrigger id="prop-person"><SelectValue placeholder="Choose a worker" /></SelectTrigger>
                    <SelectContent>{d.team.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select></div>
                <div className="space-y-1"><Label htmlFor="prop-position">Position</Label>
                  <Select value={position} onValueChange={setPosition}><SelectTrigger id="prop-position"><SelectValue placeholder="Choose a position" /></SelectTrigger>
                    <SelectContent>{open.map((p) => <SelectItem key={p.label} value={p.label}>{p.label} ({p.headcount - p.filled} open)</SelectItem>)}</SelectContent></Select></div>
              </div>
              {confirmable.length > 0 && (
                <fieldset className="space-y-2"><legend className="text-sm font-medium">Your agency confirms for this worker</legend>
                  {confirmable.map((r) => (
                    <div key={r.key} className="flex items-start gap-2">
                      <Checkbox id={`prop-att-${r.key}`} className="mt-1" checked={attested.includes(r.key)} onCheckedChange={(on) => setAttested(on ? [...attested, r.key] : attested.filter((k) => k !== r.key))} />
                      <Label htmlFor={`prop-att-${r.key}`} className="font-normal leading-snug">{r.label}</Label>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">Leave a box empty if it is not done yet. The worker can still be approved and stays pending until everything is met.</p>
                </fieldset>
              )}
              <Button type="submit" className="min-h-10" disabled={!person || !position || act.isPending}>{act.isPending ? 'Saving…' : 'Propose worker'}</Button>
            </form>
          )}

        {live.length === 0 ? <p className="text-sm text-muted-foreground">Nobody proposed yet.</p> : (
          <ul className="divide-y rounded-md border" data-testid="agency-proposals">{live.map((p) => {
            const missing = missingReqs(p.requirements);
            return (
              <li key={p.id} className="space-y-2 p-3 text-sm" data-testid="agency-proposal">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0"><p className="break-words font-medium">{p.name}</p><p className="text-muted-foreground">{p.position}</p></div>
                  <Badge variant={p.status === 'approved' && p.roster === 'active' ? 'default' : 'secondary'} className="whitespace-normal text-left">{proposalLabel(p.status, p.roster, p.unassign_requested)}</Badge>
                </div>
                {p.requirements.length > 0 && <p className="break-words text-muted-foreground">{missing.length ? `Missing: ${missing.map((r) => r.label).join(', ')}` : 'All requirements met'}
                  {p.requirements.some((r) => r.how) ? ` · Met: ${p.requirements.filter((r) => r.how).map((r) => `${r.label} (${REQ_HOW[r.how!]})`).join(', ')}` : ''}</p>}
                {p.status === 'proposed' && <Button variant="outline" size="sm" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ kind: 'withdraw', id: p.id }, { onSuccess: () => toast.success('Withdrawn'), onError: fail })}>Withdraw</Button>}
                {p.status === 'approved' && !p.unassign_requested && asking?.id !== p.id && <Button variant="outline" size="sm" className="min-h-10" onClick={() => setAsking({ id: p.id, note: '' })}>Ask to unassign</Button>}
                {asking?.id === p.id && (
                  <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act.mutate({ kind: 'unassign', id: p.id, note: asking.note }, { onSuccess: () => { toast.success('Request sent. Fairfield Response Group will confirm.'); setAsking(null); }, onError: fail }); }}>
                    <div className="min-w-0 flex-1 basis-56 space-y-1"><Label htmlFor={`un-${p.id}`}>Note for Fairfield Response Group (optional)</Label><Input id={`un-${p.id}`} value={asking.note} maxLength={500} onChange={(e) => setAsking({ ...asking, note: e.target.value })} /></div>
                    <Button type="submit" className="min-h-10" disabled={act.isPending}>Send request</Button><Button type="button" variant="ghost" className="min-h-10" onClick={() => setAsking(null)}>Cancel</Button>
                  </form>
                )}
              </li>
            );
          })}</ul>
        )}
        {past.length > 0 && (
          <div className="space-y-1"><h3 className="text-sm font-medium">Earlier</h3>
            <ul className="divide-y rounded-md border" data-testid="agency-proposals-past">{past.map((p) => (
              <li key={p.id} className="p-3 text-sm"><p className="break-words"><span className="font-medium">{p.name}</span> · {p.position} · {proposalLabel(p.status, p.roster)}</p>
                {p.shared_note && <p className="break-words text-muted-foreground">Note from Fairfield Response Group: {p.shared_note}</p>}</li>
            ))}</ul></div>
        )}
      </CardContent>
    </Card>
  );
}
