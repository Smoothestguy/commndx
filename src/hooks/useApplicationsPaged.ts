import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AppTab } from "@/lib/applicationTabs";
import type { Application } from "@/integrations/supabase/hooks/useStaffingApplications";

export interface ApplicationListQuery { search: string; projectId?: string; locationId?: string; postingId?: string; experience?: string }
export type ApplicationTabCounts = Record<AppTab, number> & { postings: string[] };

const FULL = "*, applicants (*), job_postings (*, project_task_orders (*, projects:project_id (name)))";
const FOLD = "id,status,applicant_id,job_posting_id,submitted_at,created_at,job_postings(project_task_orders(title))";
const args = (q: ApplicationListQuery) => ({ p_search: q.search.trim(), p_project: q.projectId ?? null, p_posting: q.postingId ?? null, p_experience: q.experience ?? null, p_location: q.locationId ?? null });
// The database decides the tab, the search and who is folded under an approval; the browser never loads the whole list.
const db = supabase as unknown as { rpc: (fn: string, a?: Record<string, unknown>) => any };

/** One page of one tab, newest first; only that page is downloaded. Keys start with ["applications"] so status changes refresh them. */
export function useApplicationsPage(tab: AppTab, query: ApplicationListQuery, page: number, size: number) {
  return useQuery({
    queryKey: ["applications", "page", tab, query, page, size],
    placeholderData: keepPreviousData,
    staleTime: 30000,
    queryFn: async () => {
      const { data, error } = await db.rpc("applications_tab_rows", { p_tab: tab, ...args(query) }).select(FULL)
        .order("submitted_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).order("id").range((Math.max(1, page) - 1) * size, Math.max(1, page) * size - 1);
      if (error) throw error;
      return (data ?? []) as Application[];
    },
  });
}

/** The four tab totals and the postings that have applications, without downloading any application. */
export function useApplicationTabCounts(query: ApplicationListQuery) {
  return useQuery({
    queryKey: ["applications", "counts", query],
    placeholderData: keepPreviousData,
    staleTime: 30000,
    queryFn: async () => {
      const { data, error } = await db.rpc("applications_tab_counts", args(query));
      if (error) throw error;
      return data as ApplicationTabCounts;
    },
  });
}

/** Approved people's other undecided applications, for the "Also applied" note (a few dozen light rows). */
export function useApplicationFoldScope() {
  return useQuery({
    queryKey: ["applications", "fold-scope"],
    staleTime: 60000,
    queryFn: async () => {
      const { data, error } = await db.rpc("applications_fold_scope").select(FOLD);
      if (error) throw error;
      return (data ?? []) as Application[];
    },
  });
}
