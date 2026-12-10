import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUserRole } from "@/hooks/useUserRole";

export interface StalePosting {
  posting_id: string;
  task_order_id: string;
  project_id: string;
  title: string;
  project_name: string | null;
  stale_count: number;
  textable_count: number;
}

/** Closed postings that still hold pending applications older than 14 days (admin/manager only). */
export function useStalePostings() {
  const { isAdmin, isManager } = useUserRole();
  return useQuery({
    queryKey: ["stale-postings"],
    enabled: isAdmin || isManager,
    staleTime: 60000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("stale_posting_summary");
      if (error) throw error;
      return (data ?? []) as StalePosting[];
    },
  });
}
