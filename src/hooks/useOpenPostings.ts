import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { tabOf } from "@/lib/applicationTabs";

export interface OpenPosting { id: string; title: string; request_id: string; location_id: string | null; newCount: number; approvedCount: number }

/** Open postings of a project (optionally one site) with their New and Approved counts. Counts only: no applicant data. */
export function useOpenPostings(projectId?: string, locationId?: string) {
  return useQuery({
    queryKey: ["open-postings", projectId, locationId ?? null],
    enabled: !!projectId,
    queryFn: async () => {
      let q = (supabase as any).from("job_postings")
        .select("id, project_task_orders!inner(id, title, project_id, location_id)")
        .eq("is_open", true).eq("project_task_orders.project_id", projectId);
      if (locationId) q = q.eq("project_task_orders.location_id", locationId);
      const { data, error } = await q;
      if (error) throw error;
      const postings: OpenPosting[] = (data ?? []).map((p: any) => ({ id: p.id, title: p.project_task_orders?.title || "Posting", request_id: p.project_task_orders?.id, location_id: p.project_task_orders?.location_id ?? null, newCount: 0, approvedCount: 0 }));
      const byId = new Map(postings.map((p) => [p.id, p]));
      const ids = [...byId.keys()];
      for (let offset = 0; ids.length; offset += 1000) {
        const page = await supabase.from("applications").select("job_posting_id, status").in("job_posting_id", ids).order("id").range(offset, offset + 999);
        if (page.error) throw page.error;
        for (const a of page.data ?? []) {
          const p = byId.get(a.job_posting_id as string); const tab = tabOf(a.status as string);
          if (p && tab === "new") p.newCount += 1; else if (p && tab === "approved") p.approvedCount += 1;
        }
        if ((page.data ?? []).length < 1000) break;
      }
      return postings.sort((a, b) => a.title.localeCompare(b.title));
    },
  });
}

export const postingHref = (postingId: string) => `/staffing/applications/posting/${postingId}`;
