import { useState } from 'react';
import { MISSING_PHOTO, agencyFormLabel } from '@/lib/agencyGaps';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAgencyProposalDecision, type StaffProposal } from '@/hooks/useAgencyPortal';
import { proposalLabel, REQ_HOW } from '@/lib/agencyTaskOrder';


function Row({ p, showAgency }: { p: StaffProposal; showAgency?: boolean }) {
  const act = useAgencyProposalDecision();
  const ffNow = p.requirements.filter((r) => r.how === 'ff').map((r) => r.key);
  const [checks, setChecks] = useState<string[]>(ffNow);
  const [mode, setMode] = useState<null | 'decline'>(null);
  const [reason, setReason] = useState(''), [shared, setShared] = useState('');
  const fail = (e: unknown) => toast.error((e as Error).message);
  const live = p.status === 'proposed' || p.status === 'approved';
  const dirty = live && (checks.length !== ffNow.length || checks.some((k) => !ffNow.includes(k)));
  return (
    <li className="space-y-2 p-3 text-sm" data-testid="agency-proposal-review">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/personnel/${p.personnel_id}`} className="break-words font-medium text-primary underline-offset-4 hover:underline">{p.name}</Link>
          <p className="break-words text-muted-foreground">{[showAgency ? p.vendor_name : null, p.position, p.task_order_number, showAgency ? null : p.location_name].filter(Boolean).join(' · ')}</p>
        </div>
        <Badge variant={p.status === 'proposed' ? 'default' : 'secondary'} className="whitespace-normal text-left">{proposalLabel(p.status, p.roster, !!p.unassign_requested_at)}</Badge>
      </div>
      {p.requirements.length > 0 && (
        <ul className="space-y-1" aria-label={`Requirements for ${p.name}`}>{p.requirements.map((r) => {
          const auto = r.how === 'profile' || r.how === 'agency';
          return (
            <li key={r.key} className="flex items-start gap-2">
              <Checkbox id={`req-${p.id}-${r.key}`} className="mt-0.5" disabled={!live || auto} checked={auto || checks.includes(r.key)}
                onCheckedChange={(on) => setChecks(on ? [...checks, r.key] : checks.filter((k) => k !== r.key))} />
              <Label htmlFor={`req-${p.id}-${r.key}`} className="min-w-0 break-words font-normal leading-snug">{r.label} <span className="text-muted-foreground">{r.how ? `(${REQ_HOW[r.how]})` : '(missing)'}</span></Label>
            </li>
          );
        })}</ul>
      )}
      <p className="flex flex-wrap items-center gap-2 text-muted-foreground">{p.form_complete != null && <span data-testid="proposal-form-status">{agencyFormLabel(p.form_complete)}</span>}{p.profile_missing.includes('photo') && <span className="text-warning" data-testid="proposal-missing-photo">{MISSING_PHOTO}</span>}</p>
      {p.status === 'not_approved' && <p className="break-words text-muted-foreground">Internal reason: {p.decision_reason}{p.shared_note ? ` · Shared with the agency: ${p.shared_note}` : ' · Nothing shared with the agency'}</p>}
      {p.status === 'approved' && p.unassign_requested_at && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border p-2">
          <p className="min-w-0 flex-1 basis-56 break-words">The agency asks to unassign this person{p.unassign_note ? `: ${p.unassign_note}` : '.'}</p>
          <Button size="sm" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ kind: 'unassign', id: p.id, confirm: true }, { onSuccess: () => toast.success('Unassigned from this site'), onError: fail })}>Confirm unassign</Button>
          <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ kind: 'unassign', id: p.id, confirm: false }, { onSuccess: () => toast.success('Request declined, the person stays'), onError: fail })}>Keep on site</Button>
        </div>
      )}
      {p.status === 'proposed' && mode === null && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ kind: 'decide', id: p.id, approve: true, reason: '', shared: '', checks },
            { onSuccess: (r) => toast.success((r as { roster?: string }).roster === 'active' ? 'Approved and active on the roster' : 'Approved. Pending on the roster until requirements are met.'), onError: fail })}>Approve</Button>
          <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} onClick={() => setMode('decline')}>Not approved</Button>
        </div>
      )}
      {p.status === 'proposed' && mode === 'decline' && (
        <form className="space-y-2 rounded-md border p-3" onSubmit={(e) => { e.preventDefault(); act.mutate({ kind: 'decide', id: p.id, approve: false, reason, shared, checks: [] }, { onSuccess: () => toast.success('Marked not approved'), onError: fail }); }}>
          <div className="space-y-1"><Label htmlFor={`why-${p.id}`}>Reason (internal, never shown to the agency)</Label><Input id={`why-${p.id}`} value={reason} required minLength={2} maxLength={1000} onChange={(e) => setReason(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor={`share-${p.id}`}>Note to share with the agency (optional)</Label><Input id={`share-${p.id}`} value={shared} maxLength={500} onChange={(e) => setShared(e.target.value)} /></div>
          <p className="text-xs text-muted-foreground">The agency sees "Not approved"{shared.trim() ? ' and the shared note.' : ' and nothing else.'}</p>
          <div className="flex gap-2"><Button type="submit" size="sm" className="min-h-10" disabled={act.isPending}>Save decision</Button><Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => setMode(null)}>Cancel</Button></div>
        </form>
      )}
      {p.status === 'approved' && dirty && <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending}
        onClick={() => act.mutate({ kind: 'checks', id: p.id, checks }, { onSuccess: (r) => toast.success((r as { roster: string }).roster === 'active' ? 'Saved. Active on the roster.' : 'Saved'), onError: fail })}>Save requirement checks</Button>}
      {p.status === 'approved' && !p.unassign_requested_at && <Button size="sm" variant="ghost" className="min-h-10" disabled={act.isPending}
        onClick={() => { if (window.confirm(`Unassign ${p.name} from this site?`)) act.mutate({ kind: 'unassign', id: p.id, confirm: true }, { onSuccess: () => toast.success('Unassigned from this site'), onError: fail }); }}>Unassign from this site</Button>}
    </li>
  );
}

/** FF review queue for agency proposals: approve or decline each person, tick requirements, confirm unassign requests. */
export function AgencyProposalsCard({ rows, loading, failed, showAgency }: { rows: StaffProposal[] | undefined; loading: boolean; failed: boolean; showAgency?: boolean }) {
  const waiting = (rows ?? []).filter((r) => r.status === 'proposed' || (r.status === 'approved' && r.unassign_requested_at)).length;
  return (
    <Card data-testid="agency-proposals-card">
      <CardHeader><CardTitle className="text-lg">Proposed workers{waiting ? ` · ${waiting} to review` : ''}</CardTitle>
        <CardDescription>The agency proposes its own people per position. Approved people go on the site roster as agency personnel: pending until every requirement is met, then active.</CardDescription></CardHeader>
      <CardContent>
        {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : failed ? <p role="alert" className="text-sm text-destructive">Could not load proposals.</p>
          : !rows?.length ? <p className="text-sm text-muted-foreground">No proposals yet.</p>
          : <ul className="divide-y rounded-md border">{rows.map((p) => <Row key={`${p.id}:${p.status}:${p.requirements.map((r) => r.how ?? '-').join('')}`} p={p} showAgency={showAgency} />)}</ul>}
      </CardContent>
    </Card>
  );
}
