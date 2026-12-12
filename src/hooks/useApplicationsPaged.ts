import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AppTab } from "@/lib/applicationTabs";
import type { Application } from "@/integrations/supabase/hooks/useStaffingApplications";

export interface ApplicationListQuery { search: string; projectId?: string; locationId?: string; postingId?: string; experience?: string }
export type ApplicationTabCounts = Record<AppTab, number> & { postings: string[]; states?: string[] };
/** Sort and filters chosen in "Sort & filter" (already in the shape the database expects). */
export interface ApplicationListOptions { filters: Record<string, unknown>; sort: string }
const NO_OPTIONS: ApplicationListOptions = { filters: {}, sort: "newest" };

const FULL = "*, applicants (*), job_postings (*, project_task_orders (*, projects:project_id (name)))";
const FOLD = "id,status,applicant_id,job_posting_id,submitted_at,created_at,job_postings(project_task_orders(title))";
const args = (q: ApplicationListQuery) => ({ p_search: q.search.trim(), p_project: q.projectId ?? null, p_posting: q.postingId ?? null, p_experience: q.experience ?? null, p_location: q.locationId ?? null });
// The database decides the tab, the search and who is folded under an approval; the browser never loads the whole list.
const db = supabase as unknown as { rpc: (fn: string, a?: Record<string, unknown>) => any };

/** One page of one tab, newest first; only that page is downloaded. Keys start with ["applications"] so status changes refresh them. */
export function useApplicationsPage(tab: AppTab, query: ApplicationListQuery, page: number, size: number, options: ApplicationListOptions = NO_OPTIONS) {
  return useQuery({
    queryKey: ["applications", "page", tab, query, options, page, size],
    placeholderData: keepPreviousData,
    staleTime: 30000,
    queryFn: async () => {
      // The database applies the filters and the order across every page and returns this page's ids; only those rows are read.
      const picked = await db.rpc("applications_list_page", { p_tab: tab, ...args(query), p_filters: options.filters, p_fold: true, p_sort: options.sort, p_limit: size, p_offset: (Math.max(1, page) - 1) * size });
      if (picked.error) throw picked.error;
      const ids = ((picked.data ?? []) as { id: string }[]).map((r) => r.id);
      if (!ids.length) return [] as Application[];
      const { data, error } = await (supabase as any).from("applications").select(FULL).in("id", ids);
      if (error) throw error;
      const byId = new Map(((data ?? []) as Application[]).map((r) => [r.id, r]));
      return ids.flatMap((id) => { const row = byId.get(id); return row ? [row] : []; });
    },
  });
}

/** The four tab totals and the postings that have applications, without downloading any application. */
export function useApplicationTabCounts(query: ApplicationListQuery, filters: Record<string, unknown> = NO_OPTIONS.filters) {
  return useQuery({
    queryKey: ["applications", "counts", query, filters],
    placeholderData: keepPreviousData,
    staleTime: 30000,
    queryFn: async () => {
      const { data, error } = await db.rpc("applications_list_counts", { ...args(query), p_filters: filters, p_fold: true });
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
