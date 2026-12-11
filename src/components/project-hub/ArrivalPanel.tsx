import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Navigation } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useUserRole } from '@/hooks/useUserRole';
import { arrivalStatus, type ArrivalKey, type ArrivalRow } from '../../../supabase/functions/_shared/arrival';

// Site roster: day-one arrivals for people who were sent an arrival link. Latest position only feeds the ETA;
// an arrival is a record that they reached the site, never a clock-in.
type Row = ArrivalRow & { id: string; personnel_id: string; off_site_reason: string | null; reviewed_at: string | null; personnel: { first_name: string | null; last_name: string | null } | null };
const tone: Record<ArrivalKey, string> = { arrived: 'text-success border-success/40', arrived_off_site: 'text-warning border-warning/50', on_way: 'text-primary border-primary/40', late: 'text-destructive border-destructive/40', not_started: 'text-muted-foreground' };

export function ArrivalPanel({ locationId, timezone }: { locationId: string; timezone?: string | null }) {
  const { isAdmin, isManager } = useUserRole();
  const qc = useQueryClient();
  const [open, setOpen] = useState(true);
  const zone = timezone || 'America/Chicago';
  const rows = useQuery({
    queryKey: ['arrival-rows', locationId], refetchInterval: 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 2 * 86400_000).toISOString();
      const { data, error } = await (supabase as any).from('assignment_arrivals')
        .select('id,personnel_id,report_at,share_consent_at,last_position_at,eta_at,arrived_at,in_geofence,needs_review,off_site_reason,reviewed_at,personnel:personnel_id(first_name,last_name)')
        .eq('location_id', locationId).or(`report_at.gte.${since},report_at.is.null,needs_review.eq.true`).order('report_at').limit(300);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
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
  return <section aria-label="Day-one arrivals" className="mb-4 rounded-lg border" data-testid="arrival-panel">
    <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left">
      <Navigation className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">Day-one arrivals</span><span className="block text-xs text-muted-foreground">{arrived} of {list.length} arrived · arrival only, not a clock-in</span></span>
      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <ul className="divide-y border-t">
      {list.map((r) => {
        const s = arrivalStatus(r, now, zone);
        return <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 break-words font-medium">{name(r)}</span>
          <Badge variant="outline" className={`font-normal ${tone[s.key]}`} data-testid="arrival-status">{s.label}</Badge>
          {r.arrived_at && r.off_site_reason && <p className="w-full text-xs text-muted-foreground">Reason: {r.off_site_reason}{r.reviewed_at ? ' · reviewed' : ''}</p>}
          {r.needs_review && (isAdmin || isManager) && <Button size="sm" variant="outline" className="h-9" disabled={review.isPending} onClick={() => review.mutate(r.id)}>Mark reviewed</Button>}
        </li>;
      })}
    </ul>}
  </section>;
}
