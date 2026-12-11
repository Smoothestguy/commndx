import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { SPosting, SRoster } from "@/lib/projectStaffing";

/** Counts only (no applicant data) for a project's postings and site rosters, decided in the database with the same rules as the Applications lists. */
export function useProjectStaffing(projectId?: string, enabled = true) {
  return useQuery({
    queryKey: ["project-staffing", projectId], enabled: !!projectId && enabled, staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("project_staffing_summary", { p_project: projectId });
      if (error) throw error;
      return { postings: (data?.postings ?? []) as SPosting[], rosters: (data?.rosters ?? []) as SRoster[] };
    },
  });
}
