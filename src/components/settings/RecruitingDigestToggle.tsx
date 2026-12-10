import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const KEY = "recruiting_settings";

/** Settings → Recruiting: daily recruiting digest notification for admins (default on). */
export function RecruitingDigestToggle() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["integration-setting", KEY],
    queryFn: async () => {
      const { data, error } = await supabase.from("integration_settings").select("id,setting_value").eq("setting_key", KEY).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const enabled = (q.data?.setting_value as { digest_enabled?: boolean } | null)?.digest_enabled !== false;
  const save = useMutation({
    mutationFn: async (next: boolean) => {
      const value = { ...((q.data?.setting_value as Record<string, unknown> | null) ?? {}), digest_enabled: next };
      const w = q.data
        ? await supabase.from("integration_settings").update({ setting_value: value }).eq("id", q.data.id)
        : await supabase.from("integration_settings").insert({ setting_key: KEY, setting_value: value });
      if (w.error) throw w.error;
    },
    onSuccess: (_d, next) => { qc.invalidateQueries({ queryKey: ["integration-setting", KEY] }); toast.success(next ? "Daily recruiting digest on" : "Daily recruiting digest off"); },
    onError: (e: Error) => toast.error(e.message || "Could not save"),
  });
  return (
    <div className="flex items-start justify-between gap-4 border-t pt-3">
      <div>
        <Label htmlFor="recruiting-digest" className="text-sm">Daily recruiting digest</Label>
        <p className="mt-1 text-xs text-muted-foreground">Each morning admins get one notification: new applicants, high scores, applicants waiting over 7 days and postings ready to clean up. Skipped when there is nothing to report.</p>
      </div>
      <Switch id="recruiting-digest" checked={enabled} disabled={q.isLoading || save.isPending} onCheckedChange={(v) => save.mutate(v)} />
    </div>
  );
}
