import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUserRole } from "@/hooks/useUserRole";
import { APP_TABS, type AppTab } from "@/lib/applicationTabs";
import { TAB_STATUSES, applicantSearchClauses } from "@/lib/phoneApplications";
import type { Application } from "@/integrations/supabase/hooks/useStaffingApplications";

/** Query-key root of the phone applicants list. Deliberately not ["applications"]: those caches hold full rows. */
export const PHONE_APPLICATIONS_KEY = "applications-phone";

export interface PhoneApplicationCard {
  id: string; status: string; submitted_at: string | null; created_at: string | null; contacted_at: string | null; job_posting_id: string | null;
  applicants: { first_name: string | null; last_name: string | null; city: string | null; state: string | null } | null;
  job_postings: { project_task_orders: { title: string | null; projects: { name: string | null } | null } | null } | null;
}

// Card columns only: no answers, photos or documents.
const CARD = "id,status,submitted_at,created_at,contacted_at,job_posting_id,applicants!inner(first_name,last_name,city,state),job_postings(project_task_orders(title,projects:project_id(name)))";
const DETAIL = "*, applicants (*), job_postings (*, project_task_orders (*, projects:project_id (name)))";

/** What the list is limited to: one posting, or every posting of a project and/or site (from ?project= / ?location= / ?posting=). */
export interface PhoneScope { postingId?: string; projectId?: string; locationId?: string }
const scopeKey = (s: PhoneScope) => [s.postingId ?? null, s.projectId ?? null, s.locationId ?? null];

/** The postings a project/site filter stands for (ids only). `null` = no project or site filter. */
export function usePhoneScopePostings(scope: PhoneScope) {
  const wanted = !scope.postingId && !!(scope.projectId || scope.locationId);
  return useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "scope", scope.projectId ?? null, scope.locationId ?? null], enabled: wanted, staleTime: 60000,
    queryFn: async () => {
      let q = (supabase as any).from("job_postings").select("id, project_task_orders!inner(project_id, location_id)");
      if (scope.projectId) q = q.eq("project_task_orders.project_id", scope.projectId);
      if (scope.locationId) q = q.eq("project_task_orders.location_id", scope.locationId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map((r: { id: string }) => r.id) as string[];
    },
  });
}

function scoped(select: string, options: Record<string, unknown> | undefined, tab: AppTab, term: string, postingId?: string, postingIds?: string[] | null) {
  let q = (supabase as any).from("applications").select(select, options).in("status", TAB_STATUSES[tab]);
  if (postingId) q = q.eq("job_posting_id", postingId);
  else if (postingIds) q = q.in("job_posting_id", postingIds);
  for (const clause of applicantSearchClauses(term)) q = q.or(clause, { referencedTable: "applicants" });
  return q;
}

/** One page of cards for one tab, searched on the server. Only this page is downloaded; the total comes from the tab counts. */
export function usePhoneApplicationPage(tab: AppTab, term: string, scope: PhoneScope, postingIds: string[] | null | undefined, page: number, size: number) {
  const postingId = scope.postingId;
  return useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "list", tab, term, scopeKey(scope).join("|"), page, size],
    enabled: postingIds !== undefined,
    // Turning a page keeps the cards on screen until the next ones arrive; another tab or search never shows the old people.
    placeholderData: (previous: PhoneApplicationCard[] | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined) =>
      previousQuery?.queryKey[2] === tab && previousQuery?.queryKey[3] === term && previousQuery?.queryKey[4] === scopeKey(scope).join("|") ? previous : undefined,
    staleTime: 30000,
    queryFn: async () => {
      const from = (Math.max(1, page) - 1) * size;
      const { data, error } = await scoped(CARD, undefined, tab, term, postingId, postingIds)
        .order("submitted_at", { ascending: false, nullsFirst: false }).order("id")
        .range(from, from + size - 1);
      if (error) throw error;
      return (data ?? []) as PhoneApplicationCard[];
    },
  });
}

/** Per-tab totals from count-only requests (no rows downloaded). */
export function usePhoneApplicationCounts(term: string, scope: PhoneScope, postingIds: string[] | null | undefined) {
  const postingId = scope.postingId;
  return useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "counts", term, scopeKey(scope).join("|")],
    enabled: postingIds !== undefined,
    staleTime: 30000,
    queryFn: async () => {
      const results = await Promise.all(APP_TABS.map((t) => scoped("id,applicants!inner(id)", { count: "exact", head: true }, t.value, term, postingId, postingIds)));
      const out = {} as Record<AppTab, number>;
      results.forEach((r, i) => { if (r.error) throw r.error; out[APP_TABS[i].value] = r.count ?? 0; });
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
