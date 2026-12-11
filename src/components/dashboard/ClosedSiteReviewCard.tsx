import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useUserRole } from '@/hooks/useUserRole';
import { formatLocalDate } from '@/lib/dateUtils';
import { endable, groupClosedSites, type ClosedSiteRow } from '@/lib/closedSites';

// Home card: people still shown as assigned to a site that has closed. Admins and managers see it; only an
// admin can end the assignments. Ending keeps every worked day and dates the end to the site's last day.
export function ClosedSiteReviewCard() {
  const { isAdmin, isManager } = useUserRole();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['closed-site-review'], enabled: isAdmin || isManager, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('closed_site_active_assignments');
      if (error) throw error;
      return (data ?? []) as ClosedSiteRow[];
    },
  });
  const rows = q.data ?? [];
  const groups = useMemo(() => groupClosedSites(rows), [rows]);
  const [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set()); // unticked; everyone eligible starts ticked
  const chosen = useMemo(() => new Set(rows.filter(r => !off.has(r.assignment_id)).map(r => r.assignment_id)), [rows, off]);
  const ids = endable(rows, chosen);
  const end = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).rpc('end_closed_site_assignments', { p_assignment_ids: ids });
      if (error) throw error;
      return data as { ended: number; skipped: { name: string; reason: string }[] };
    },
    onSuccess: (r) => {
      toast.success(`${r.ended} assignment${r.ended === 1 ? '' : 's'} ended${r.skipped?.length ? ` · ${r.skipped.length} skipped (${r.skipped.map(s => `${s.name}: ${s.reason}`).join('; ')})` : ''}`);
      setConfirm(false); setOff(new Set());
      for (const key of ['closed-site-review', 'location-assignments', 'location-staffing', 'home-operations', 'phone-today']) void qc.invalidateQueries({ queryKey: [key] });
      void qc.invalidateQueries();
    },
    onError: (e: Error) => { toast.error(e.message || 'Could not end these assignments'); setConfirm(false); },
  });
  if (!(isAdmin || isManager) || q.isLoading || q.error || !rows.length) return null;
  const toggle = (id: string) => setOff(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return <section aria-label="Closed sites to review" className="rounded-lg border border-warning/40 bg-warning/5">
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="w-full min-h-12 flex items-center gap-3 px-3 py-2 text-left">
      <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
      <span className="flex-1 min-w-0 text-sm"><span className="font-semibold">{rows.length} {rows.length === 1 ? 'person is' : 'people are'} still assigned to {groups.length} closed site{groups.length === 1 ? '' : 's'}</span><span className="block text-xs text-muted-foreground">Review and end these assignments. Worked days are kept.</span></span>
      <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div className="border-t px-3 py-3 space-y-4">
      {groups.map(g => <div key={g.location_id} className="space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold break-words">{g.location_name}</span>
          <span className="text-xs text-muted-foreground">{g.project_name ? `${g.project_name} · ` : ''}{g.site_status} · last day {formatLocalDate(g.end_date, 'MM/dd/yyyy')} ({g.end_source})</span>
        </div>
        <ul className="divide-y rounded-md border bg-background">
          {g.rows.map(r => <li key={r.assignment_id} className="flex items-center gap-3 px-3 min-h-11 py-1.5">
            {isAdmin && <Checkbox aria-label={`End assignment for ${r.name}`} checked={chosen.has(r.assignment_id) && !r.on_site_now} disabled={r.on_site_now} onCheckedChange={() => toggle(r.assignment_id)} />}
            <Link to={`/personnel/${r.personnel_id}`} className="flex-1 min-w-0 text-sm hover:underline break-words">{r.name || 'Unnamed'}{r.role_label ? <span className="text-muted-foreground"> · {r.role_label}</span> : null}</Link>
            {r.on_site_now && <Badge variant="outline" className="text-warning border-warning/40 shrink-0">Clocked in now</Badge>}
          </li>)}
        </ul>
      </div>)}
      {isAdmin
        ? <Button className="min-h-11 w-full sm:w-auto" disabled={!ids.length || end.isPending} onClick={() => setConfirm(true)}>End {ids.length} assignment{ids.length === 1 ? '' : 's'}</Button>
        : <p className="text-xs text-muted-foreground">Only an admin can end these assignments.</p>}
    </div>}
    <AlertDialog open={confirm} onOpenChange={v => { if (!end.isPending) setConfirm(v); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>End {ids.length} assignment{ids.length === 1 ? '' : 's'}?</AlertDialogTitle>
          <AlertDialogDescription>Each person is unassigned from the closed site as of the day after its last day. Hours, signatures and history stay as they are, and the change is recorded in the activity log. Anyone clocked in right now is skipped.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={end.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={end.isPending} onClick={(e) => { e.preventDefault(); end.mutate(); }}>{end.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}End assignments</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
