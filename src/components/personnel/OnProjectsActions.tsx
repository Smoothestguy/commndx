import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Building2, UserMinus, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useVendorOptions } from '@/integrations/supabase/hooks/useVendors';
import { useCustomers } from '@/integrations/supabase/hooks/useCustomers';
import { useDeletePersonnel, useUpdatePersonnel } from '@/integrations/supabase/hooks/usePersonnel';
import { useSetStatus } from '@/integrations/supabase/hooks/usePersonnelStatus';
import { useUnassignPersonnel } from '@/integrations/supabase/hooks/useLocationStaffing';
import { requestRateCrew } from '@/lib/rateCrewPrompt';
import { UNASSIGNMENT_REASONS, useUnassignPersonnelFromProject, type UnassignmentReason } from '@/integrations/supabase/hooks/usePersonnelProjectAssignments';
import { useAuditLog } from '@/hooks/useAuditLog';
import { ON_PROJECTS_KEY } from '@/hooks/usePersonnelActiveAssignments';
import { companyPatch, type PersonProject } from '@/lib/onProjects';
import { personnelSegment } from '@/lib/personnelSegment';
import type { WorksFor } from '@/lib/personnelEmployer';

interface Person { id: string; first_name: string; last_name: string; vendor_id?: string | null; employer_customer_id?: string | null; non_billable?: boolean | null }
type Mode = 'unassign' | 'deactivate' | 'company' | null;

const REFRESH = ['personnel', 'personnel-stats', 'personnel-lite-active', 'personnel-project-assignments', 'personnel-by-project', 'project-roster', 'project-agencies',
  'location-assignments', 'location-staffing-summary', 'personnel-current-status'];

/** Row controls for the On Projects view; every write goes through the existing assignment, status and personnel mutations. */
export function OnProjectsActions({ person, projects }: { person: Person; projects: PersonProject[] }) {
  const qc = useQueryClient();
  const { logAction } = useAuditLog();
  const { data: vendors = [] } = useVendorOptions();
  const { data: customers = [] } = useCustomers();
  const unassignSite = useUnassignPersonnel();
  const unassignProject = useUnassignPersonnelFromProject();
  const deactivate = useDeletePersonnel();
  const setStatus = useSetStatus();
  const update = useUpdatePersonnel();
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<UnassignmentReason>('other');
  const [worksFor, setWorksFor] = useState<WorksFor>('frg');
  const [companyId, setCompanyId] = useState('');
  const name = `${person.first_name} ${person.last_name}`;
  const siteCount = projects.reduce((n, p) => n + p.locations.length, 0);
  const summary = projects.map(p => p.locations.length ? `${p.project_name} (${p.locations.map(l => l.name).join(', ')})` : p.project_name).join('; ');

  const open = (m: Mode) => {
    if (m === 'company') {
      const seg = personnelSegment(person);
      setWorksFor(seg);
      setCompanyId(seg === 'customer' ? person.employer_customer_id ?? '' : seg === 'agency' ? person.vendor_id ?? '' : '');
    }
    setReason('other');
    setMode(m);
  };
  const refresh = () => { qc.invalidateQueries({ queryKey: ON_PROJECTS_KEY }); for (const k of REFRESH) qc.invalidateQueries({ queryKey: [k] }); };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); setMode(null); }
    catch { /* each mutation already reports its own error; whatever saved stays saved */ }
    finally { refresh(); setBusy(false); }
  };

  const doUnassign = () => run(async () => {
    // Sequential writes: an error stops the run and the view refreshes to show what is left.
    for (const p of projects) {
      for (const l of p.locations) await unassignSite.mutateAsync({ id: l.assignment_id, location_id: l.id });
      if (p.assignment_id) {
        await unassignProject.mutateAsync({ assignmentId: p.assignment_id, reason, notes: 'Unassigned from Personnel · On Projects' });
        requestRateCrew({ projectId: p.project_id, personnelIds: [person.id], auto: true });
      }
    }
    await logAction({ actionType: 'update', resourceType: 'personnel', resourceId: person.id, resourceNumber: name,
      metadata: { action: 'unassigned_from_projects', reason, projects: projects.map(p => ({ project_id: p.project_id, location_ids: p.locations.map(l => l.id) })) } as any });
  });

  const doDeactivate = () => run(async () => {
    await setStatus.mutateAsync({ personnelIds: [person.id], status: 'demobilized', project_id: projects[0]?.project_id ?? null, note: 'Deactivated from Personnel · On Projects' });
    await deactivate.mutateAsync(person.id);
  });

  const doCompany = () => run(async () => {
    await update.mutateAsync({ id: person.id, updates: companyPatch(worksFor, companyId, person) });
    toast.success('Company updated');
  });

  const companyLabel = worksFor === 'frg' ? 'FRG'
    : worksFor === 'agency' ? vendors.find(v => v.id === companyId)?.name
    : customers.find(c => c.id === companyId)?.name;
  const companyReady = worksFor === 'frg' || !!companyId;
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className="flex items-center gap-1" onClick={stop}>
      <Button size="sm" variant="outline" className="h-8 px-2" onClick={() => open('unassign')}><UserMinus className="h-3.5 w-3.5 mr-1" />Unassign</Button>
      <Button size="sm" variant="outline" className="h-8 px-2" onClick={() => open('company')}><Building2 className="h-3.5 w-3.5 mr-1" />Company</Button>
      <Button size="sm" variant="outline" className="h-8 px-2 text-destructive hover:text-destructive" onClick={() => open('deactivate')}><UserX className="h-3.5 w-3.5 mr-1" />Deactivate</Button>

      <Dialog open={mode === 'unassign'} onOpenChange={o => !o && !busy && setMode(null)}>
        <DialogContent onClick={stop}>
          <DialogHeader>
            <DialogTitle>Unassign {name}?</DialogTitle>
            <DialogDescription>
              Ends {projects.length} project assignment{projects.length === 1 ? '' : 's'}{siteCount ? ` and ${siteCount} location assignment${siteCount === 1 ? '' : 's'}` : ''}: {summary}. Worked time, sheets and history are kept.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Select value={reason} onValueChange={v => setReason(v as UnassignmentReason)}>
              <SelectTrigger aria-label="Reason"><SelectValue /></SelectTrigger>
              <SelectContent>{UNASSIGNMENT_REASONS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Cancel</Button>
            <Button disabled={busy} onClick={doUnassign}>{busy ? 'Unassigning…' : 'Unassign'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mode === 'deactivate'} onOpenChange={o => !o && !busy && setMode(null)}>
        <DialogContent onClick={stop}>
          <DialogHeader>
            <DialogTitle>Deactivate {name}?</DialogTitle>
            <DialogDescription>
              Sets them to Inactive and marks them unassigned from the project{projects[0] ? ` on ${projects[0].project_name}` : ''}, which takes them off active rosters. Nothing is deleted, and they can be reactivated later.
              {projects.length > 1 ? ' They are on more than one project — use Unassign first to end the other assignments.' : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Cancel</Button>
            <Button variant="destructive" disabled={busy} onClick={doDeactivate}>{busy ? 'Deactivating…' : 'Deactivate'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mode === 'company'} onOpenChange={o => !o && !busy && setMode(null)}>
        <DialogContent onClick={stop}>
          <DialogHeader>
            <DialogTitle>Set company for {name}</DialogTitle>
            <DialogDescription>Choose who this person works for. Only one can be set; the others are cleared. A customer employer is non-billable.</DialogDescription>
          </DialogHeader>
          <RadioGroup value={worksFor} onValueChange={v => { setWorksFor(v as WorksFor); setCompanyId(''); }} className="flex flex-wrap gap-4">
            {([['frg', 'FRG'], ['agency', 'Vendor / Agency'], ['customer', 'Customer']] as const).map(([v, l]) => (
              <div key={v} className="flex items-center gap-2"><RadioGroupItem value={v} id={`wf-${person.id}-${v}`} /><Label htmlFor={`wf-${person.id}-${v}`}>{l}</Label></div>
            ))}
          </RadioGroup>
          {worksFor !== 'frg' && (
            <Select value={companyId} onValueChange={setCompanyId}>
              <SelectTrigger aria-label={worksFor === 'agency' ? 'Vendor or agency' : 'Customer'}><SelectValue placeholder={worksFor === 'agency' ? 'Choose a vendor or agency' : 'Choose a customer'} /></SelectTrigger>
              <SelectContent>
                {(worksFor === 'agency' ? vendors : customers).map((o: any) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Cancel</Button>
            <Button disabled={busy || !companyReady} onClick={doCompany}>{busy ? 'Saving…' : `Set to ${companyLabel ?? '…'}`}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
