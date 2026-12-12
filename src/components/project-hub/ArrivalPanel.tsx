import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Navigation } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useUserRole } from '@/hooks/useUserRole';
import { arrivalStatus, type ArrivalKey, type ArrivalRow } from '../../../supabase/functions/_shared/arrival';

// Site roster: who has left, their ETA and who has arrived, for people with an arrival link. "Left" and the ETA come
// from the worker tapping Start route (two location points at most, nothing tracked in between); an arrival is a
// record that they reached the site, never a clock-in. Red = ETA after the report time, amber = not left yet (call).
type Row = ArrivalRow & { id: string; personnel_id: string; assignment: { commute_minutes: number | null } | null; off_site_reason: string | null; reviewed_at: string | null; personnel: { first_name: string | null; last_name: string | null } | null };
const tone: Record<ArrivalKey, string> = { arrived: 'text-success border-success/40', arrived_off_site: 'text-warning border-warning/50', left: 'text-primary border-primary/40', late: 'text-destructive border-destructive/50 font-medium', not_left: 'text-warning border-warning/60 font-medium', not_started: 'text-muted-foreground' };

export type ArrivalPanelRow = Row;
/** Current arrival record per person at a site (plus any earlier one still waiting for review); shared with the roster table. */
export function useArrivalRows(locationId: string) {
  return useQuery({
    queryKey: ['arrival-rows', locationId], refetchInterval: 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 18 * 3600_000).toISOString();
      const { data, error } = await (supabase as any).from('assignment_arrivals')
        .select('id,personnel_id,report_at,work_date,departed_at,leave_by_at,eta_at,arrived_at,in_geofence,needs_review,off_site_reason,reviewed_at,personnel:personnel_id(first_name,last_name),assignment:location_assignment_id(commute_minutes)')
        .eq('location_id', locationId).or(`report_at.gte.${since},report_at.is.null,needs_review.eq.true`).order('report_at', { ascending: false }).limit(300);
      if (error) throw error;
      // One line per person (their current shift), plus any earlier arrival still waiting for review.
      const seen = new Set<string>();
      return ((data ?? []) as Row[]).filter((r) => { const first = !seen.has(r.personnel_id); seen.add(r.personnel_id); return first || r.needs_review; }).reverse();
    },
  });
}

export function ArrivalPanel({ locationId, timezone, collapsed }: { locationId: string; timezone?: string | null; collapsed?: boolean }) {
  const { isAdmin, isManager } = useUserRole();
  const qc = useQueryClient();
  const [open, setOpen] = useState(!collapsed);
  const zone = timezone || 'America/Chicago';
  const rows = useArrivalRows(locationId);
  const review = useMutation({
    mutationFn: async (id: string) => {
      const { data: u } = await supabase.auth.getUser();
      const { error } = await (supabase as any).from('assignment_arrivals').update({ needs_review: false, reviewed_at: new Date().toISOString(), reviewed_by: u.user?.id ?? null }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Marked as reviewed'); void qc.invalidateQueries({ queryKey: ['arrival-rows', locationId] }); },
    onError: () => toast.error('Could not save the review'),
  });
  const list = rows.data ?? [];
  if (!list.length) return null;
  const now = Date.now();
  const name = (r: Row) => [r.personnel?.first_name, r.personnel?.last_name].filter(Boolean).join(' ') || 'Unnamed';
  const arrived = list.filter((r) => r.arrived_at).length;
  return <section aria-label="On the way and arrivals" className="mb-4 rounded-lg border" data-testid="arrival-panel">
    <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left">
      <Navigation className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">On the way and arrivals</span><span className="block text-xs text-muted-foreground">{arrived} of {list.length} arrived · arrival only, not a clock-in</span></span>
      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <ul className="divide-y border-t">
      {list.map((r) => {
        const s = arrivalStatus(r, zone, now);
        return <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 break-words font-medium">{name(r)}</span>
          <Badge variant="outline" className={`font-normal ${tone[s.key]}`} data-testid="arrival-status">{s.label}</Badge>
          {r.arrived_at && r.assignment?.commute_minutes != null && <span className="text-xs text-muted-foreground" data-testid="arrival-commute">{r.assignment.commute_minutes} min drive</span>}
          {r.arrived_at && r.off_site_reason && <p className="w-full text-xs text-muted-foreground">Reason: {r.off_site_reason}{r.reviewed_at ? ' · reviewed' : ''}</p>}
          {r.needs_review && (isAdmin || isManager) && <Button size="sm" variant="outline" className="h-9" disabled={review.isPending} onClick={() => review.mutate(r.id)}>Mark reviewed</Button>}
        </li>;
      })}
    </ul>}
  </section>;
}
