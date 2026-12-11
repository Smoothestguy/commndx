import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type UptimeState = { status?: "up" | "down"; misses?: number; first_miss_at?: string | null; alerted?: boolean; last_check_at?: string | null; last_ok_at?: string | null; detail?: string | null };

/** The address an outside uptime service can check: it answers OK only while the database answers. */
export const healthCheckAddress = () => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/uptime-check`;

/** Last result of the 2-minute site and database check, plus the address for an outside monitor. */
export function UptimeStatus({ alertPhoneSet }: { alertPhoneSet: boolean }) {
  const { data: state } = useQuery({
    queryKey: ["uptime-state"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("integration_settings").select("setting_value").eq("setting_key", "uptime_state").maybeSingle();
      if (error) throw error;
      return (data?.setting_value ?? null) as UptimeState | null;
    },
  });
  const down = state?.status === "down" || (state?.misses ?? 0) > 0;
  const copy = async () => {
    try { await navigator.clipboard.writeText(healthCheckAddress()); toast.success("Health check address copied"); }
    catch { toast.error("Could not copy. Select the address and copy it by hand."); }
  };
  return (
    <div className="space-y-3 rounded-md border p-3" data-testid="uptime-status">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Uptime alerts</h3>
        <Badge variant={!state ? "secondary" : down ? "destructive" : "default"}>
          {!state ? "Waiting for the first check" : state.status === "down" ? "Down" : down ? "One check missed" : "Up"}
        </Badge>
        {state?.last_check_at && <span className="text-xs text-muted-foreground">checked {formatDistanceToNow(new Date(state.last_check_at), { addSuffix: true })}</span>}
      </div>
      <p className="text-sm text-muted-foreground">
        The site and the database are checked every 2 minutes. After 2 misses in a row, one text goes to the alert phone above and one notice to the bell, then one more when it is back up.
        {down && state?.detail ? ` Now: ${state.detail}.` : ""}
      </p>
      {!alertPhoneSet && <p className="text-sm font-medium text-amber-600 dark:text-amber-400">No alert phone is saved, so outage alerts only reach the bell. Add the number above.</p>}
      <div className="space-y-1.5">
        <p className="text-sm text-muted-foreground">
          This check runs from the database, so it cannot warn you while the database itself is down. For that, point an outside uptime service at this address every 2 minutes (it should expect the word <span className="font-mono">true</span>) and at the site's home page:
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded bg-muted px-2 py-1.5 text-xs" data-testid="health-address">{healthCheckAddress()}</code>
          <Button size="sm" variant="outline" className="min-h-11 sm:min-h-9" onClick={copy}><Copy className="mr-1.5 h-4 w-4" />Copy</Button>
        </div>
      </div>
    </div>
  );
}
