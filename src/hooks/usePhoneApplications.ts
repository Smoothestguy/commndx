import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUserRole } from "@/hooks/useUserRole";
import { APP_TABS, type AppTab } from "@/lib/applicationTabs";
import { TAB_STATUSES } from "@/lib/phoneApplications";
import type { Application } from "@/integrations/supabase/hooks/useStaffingApplications";

/** Query-key root of the phone applicants list. Deliberately not ["applications"]: those caches hold full rows. */
export const PHONE_APPLICATIONS_KEY = "applications-phone";

export interface PhoneApplicationCard {
  id: string; status: string; submitted_at: string | null; created_at: string | null; contacted_at: string | null; job_posting_id: string | null; /** Straight-line miles to the selected site, when sorting by closest. */ miles?: number | null;
  applicants: { first_name: string | null; last_name: string | null; city: string | null; state: string | null } | null;
  job_postings: { project_task_orders: { title: string | null; projects: { name: string | null } | null } | null } | null;
}

// Card columns only: no answers, photos or documents.
const CARD = "id,status,submitted_at,created_at,contacted_at,job_posting_id,applicants!inner(first_name,last_name,city,state),job_postings(project_task_orders(title,projects:project_id(name)))";
const DETAIL = "*, applicants (*), job_postings (*, project_task_orders (*, projects:project_id (name)))";

/** What the list is limited to: one posting, or every posting of a project and/or site (from ?project= / ?location= / ?posting=). */
export interface PhoneScope { postingId?: string; projectId?: string; locationId?: string }
const scopeKey = (s: PhoneScope) => [s.postingId ?? null, s.projectId ?? null, s.locationId ?? null];

/** Sort and filters chosen in "Sort & filter" (already in the shape the database expects). */
export interface ListOptions { filters: Record<string, unknown>; sort: string }
const NO_OPTIONS: ListOptions = { filters: {}, sort: "newest" };
const db = supabase as unknown as { rpc: (fn: string, a?: Record<string, unknown>) => any };
// The database applies the search, the project/site/posting and every filter; the phone list keeps its own totals rule (p_fold false).
const listArgs = (term: string, scope: PhoneScope, options: ListOptions) => ({
  p_search: term.trim(), p_project: scope.postingId ? null : scope.projectId ?? null, p_posting: scope.postingId ?? null, p_experience: null,
  p_location: scope.postingId ? null : scope.locationId ?? null, p_filters: options.filters, p_fold: false,
});

/** One page of cards for one tab: the database picks and orders the page, then only those cards are downloaded. The total comes from the tab counts. */
export function usePhoneApplicationPage(tab: AppTab, term: string, scope: PhoneScope, page: number, size: number, options: ListOptions = NO_OPTIONS) {
  const optionsKey = JSON.stringify(options);
  return useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "list", tab, term, scopeKey(scope).join("|"), optionsKey, page, size],
    // Turning a page keeps the cards on screen until the next ones arrive; another tab, search or filter never shows the old people.
    placeholderData: (previous: PhoneApplicationCard[] | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined) =>
      previousQuery?.queryKey[2] === tab && previousQuery?.queryKey[3] === term && previousQuery?.queryKey[4] === scopeKey(scope).join("|") && previousQuery?.queryKey[5] === optionsKey ? previous : undefined,
    staleTime: 30000,
    queryFn: async () => {
      const picked = await db.rpc("applications_list_page", { p_tab: tab, ...listArgs(term, scope, options), p_sort: options.sort, p_limit: size, p_offset: (Math.max(1, page) - 1) * size });
      if (picked.error) throw picked.error;
      const order = (picked.data ?? []) as { id: string; miles: number | null }[];
      if (!order.length) return [] as PhoneApplicationCard[];
      const { data, error } = await (supabase as any).from("applications").select(CARD).in("id", order.map((o) => o.id));
      if (error) throw error;
      const byId = new Map(((data ?? []) as PhoneApplicationCard[]).map((r) => [r.id, r]));
      return order.flatMap((o) => { const row = byId.get(o.id); return row ? [{ ...row, miles: o.miles }] : []; });
    },
  });
}

/** Per-tab totals for the same search, scope and filters (no rows downloaded), plus the states to offer in the filter. */
export function usePhoneApplicationCounts(term: string, scope: PhoneScope, options: ListOptions = NO_OPTIONS) {
  const filterKey = JSON.stringify(options.filters);
  return useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "counts", term, scopeKey(scope).join("|"), filterKey],
    staleTime: 30000,
    placeholderData: (previous: (Record<AppTab, number> & { states: string[] }) | undefined) => previous,
    queryFn: async () => {
      const { data, error } = await db.rpc("applications_list_counts", listArgs(term, scope, options));
      if (error) throw error;
      const out = { states: (data?.states ?? []) as string[] } as Record<AppTab, number> & { states: string[] };
      for (const t of APP_TABS) out[t.value] = Number(data?.[t.value] ?? 0);
      return out;
    },
  });
}

/** The full application, loaded only when its card is opened. */
export function usePhoneApplicationDetail(id: string | null) {
  return useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "detail", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("applications").select(DETAIL).eq("id", id!).maybeSingle();
      if (error) throw error;
      return data as unknown as Application | null;
    },
  });
}

/** How many applications wait in New, for the phone badge. Count only. */
export function useNewApplicationsCount(enabled = true) {
  const { isAdmin, isManager } = useUserRole();
  return useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "new-count"],
    enabled: enabled && (isAdmin || isManager),
    staleTime: 60000, refetchInterval: 120000,
    queryFn: async () => {
      const { count, error } = await supabase.from("applications").select("id", { count: "exact", head: true }).in("status", TAB_STATUSES.new as never);
      if (error) throw error;
      return count ?? 0;
    },
  });
}
