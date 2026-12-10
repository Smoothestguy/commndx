import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface RecruitingMetricRow {
  applications: number;
  actioned: number;
  median_hours_to_first_action: number | null;
  approved: number;
  approve_rate: number | null;
  postings: number;
  postings_filled: number;
  median_days_to_fill: number | null;
  assigned: number;
  showed: number;
  show_rate: number | null;
  retention_eligible: number;
  retained: number;
  retention_rate: number | null;
}
export interface RecruitingSourceRow { source: string; applications: number; approved: number; approve_rate: number | null; assigned: number; showed: number }
export interface RecruitingMetrics {
  overall: RecruitingMetricRow;
  postings: (RecruitingMetricRow & { posting_id: string; title: string | null })[];
  by_source: RecruitingSourceRow[];
  unknown_source: number;
}

/** Admin/manager-only summary computed in the database. `days` limits to recent applications. */
export function useRecruitingMetrics(opts: { projectId?: string; days?: number; enabled?: boolean }) {
  return useQuery({
    queryKey: ["recruiting-metrics", opts.projectId ?? null, opts.days ?? null],
    enabled: opts.enabled !== false,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("recruiting_metrics", { p_project_id: opts.projectId ?? null, p_days: opts.days ?? null });
      if (error) throw error;
      return data as unknown as RecruitingMetrics;
    },
  });
}
