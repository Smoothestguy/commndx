import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { sourceLabel } from "@/lib/applySource";

/** Where the application came from and, when a worker's link was used, who referred them. */
export function ApplicationSource({ source, referrerPersonnelId }: { source?: string | null; referrerPersonnelId?: string | null }) {
  const { data: referrer } = useQuery({
    queryKey: ["application-referrer", referrerPersonnelId],
    enabled: !!referrerPersonnelId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("personnel").select("id, first_name, last_name").eq("id", referrerPersonnelId!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="application-source">
      <span className="text-muted-foreground">Source</span>
      <Badge variant="outline">{sourceLabel(source)}</Badge>
      {referrerPersonnelId && (
        <span className="text-muted-foreground">
          Referred by{" "}
          {referrer ? <Link to={`/personnel/${referrer.id}`} className="font-medium text-foreground underline underline-offset-2">{referrer.first_name} {referrer.last_name}</Link> : "a crew member"}
        </span>
      )}
    </div>
  );
}

/** "Referrals: N" on a worker's profile: applications that came in through their personal link. */
export function ReferralsChip({ personnelId }: { personnelId: string }) {
  const { data } = useQuery({
    queryKey: ["personnel-referrals-count", personnelId],
    staleTime: 60 * 1000,
    queryFn: async () => {
      const { count, error } = await supabase.from("applications").select("id", { count: "exact", head: true }).eq("referrer_personnel_id", personnelId);
      if (error) throw error;
      return count ?? 0;
    },
  });
  if (data == null) return null;
  return <Badge variant={data > 0 ? "secondary" : "outline"} data-testid="referrals-count" title="Applications that came in through this person's referral link">Referrals: {data}</Badge>;
}
