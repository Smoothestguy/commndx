import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/integrations/supabase/client';

/** Site setting: Fairfield issues gear here, so the agency worker form asks agency workers for shirt and boot size. Off = it never asks. */
export function SiteGearSwitch({ locationId, canManage }: { locationId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const key = ['site-gear', locationId];
  const q = useQuery({ queryKey: key, queryFn: async () => {
    const { data, error } = await supabase.from('project_locations').select('frg_issues_gear').eq('id', locationId).single();
    if (error) throw error; return !!data.frg_issues_gear;
  } });
  const save = useMutation({
    mutationFn: async (on: boolean) => { const { error } = await supabase.from('project_locations').update({ frg_issues_gear: on }).eq('id', locationId); if (error) throw error; },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); }, onError: () => toast.error('Could not save the gear setting'),
  });
  return (
    <div className="flex items-start gap-3 rounded-md border bg-card px-3 py-3" data-testid="site-gear">
      <Switch id="site-gear-on" checked={!!q.data} disabled={!canManage || q.isLoading || save.isPending} onCheckedChange={(v) => save.mutate(v)} />
      <Label htmlFor="site-gear-on" className="text-sm leading-snug">Fairfield issues gear at this site
        <span className="block text-xs font-normal text-muted-foreground">{q.data ? 'On: agency workers are asked for their shirt and boot size on their profile form.' : 'Off: agency workers are not asked for shirt or boot size.'}</span></Label>
    </div>
  );
}
