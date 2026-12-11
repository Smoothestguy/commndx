import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { useUserRole } from '@/hooks/useUserRole';

/** Whether the leave-by reminder runs at this site (first-day check-in on); the per-person option only matters then. */
export function useCheckinOn(locationId: string) {
  return useQuery({
    queryKey: ['checkin-on', locationId], enabled: !!locationId,
    queryFn: async () => { const { data, error } = await (supabase as any).from('project_locations').select('checkin_enabled').eq('id', locationId).maybeSingle(); if (error) throw error; return data?.checkin_enabled === true; },
  });
}

/**
 * Roster row option "Text even in quiet hours" (admins and managers; the database refuses anyone else and logs who
 * switched it and when). One person's leave-by text may then go out during quiet hours, within 3 hours before their
 * report time and never before 4 AM site time.
 */
export function QuietTextMenuItem({ locationId, assignmentId, on, name }: { locationId: string; assignmentId?: string; on?: boolean; name: string }) {
  const { isAdmin, isManager } = useUserRole();
  const qc = useQueryClient();
  const checkinOn = useCheckinOn(locationId);
  const set = useMutation({
    mutationFn: async (next: boolean) => { const { error } = await (supabase as any).from('location_assignments').update({ quiet_text_override: next }).eq('id', assignmentId); if (error) throw error; return next; },
    onSuccess: (next) => {
      toast.success(next ? `${name} can get the leave-by text during quiet hours (within 3 hours of report time, never before 4 AM)` : `Quiet-hours text switched off for ${name}`);
      void qc.invalidateQueries({ queryKey: ['location-assignments'] }); void qc.invalidateQueries({ queryKey: ['quiet-text-log', locationId] });
    },
    onError: () => toast.error('Could not change quiet-hours texting'),
  });
  if (!(isAdmin || isManager) || !assignmentId || !checkinOn.data) return null;
  return <DropdownMenuCheckboxItem className="min-h-10" checked={!!on} disabled={set.isPending} onCheckedChange={v => set.mutate(v === true)}>Text even in quiet hours</DropdownMenuCheckboxItem>;
}
