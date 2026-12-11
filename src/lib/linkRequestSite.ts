import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { offerRosterCatchUp } from "@/lib/rosterCatchUp";

export const SITE_LINK_KEYS = ["requests-needing-site", "open-postings", "task-orders", "job-postings", "location-staffing", "location-pending", "location-assignments", "project-people", "project-staffing"];
/** Link a staffing request that has no site yet to a site, then offer (with a preview) to place its approved people. Nothing is sent. */
export async function linkRequestToSite(requestId: string, siteId: string, qc: QueryClient): Promise<void> {
  try {
    const { data: done, error } = await (supabase as any).from("project_task_orders").update({ location_id: siteId }).eq("id", requestId).is("location_id", null).select("id");
    if (error) throw error;
    if (!done?.length) throw new Error("This request already has a site. Refresh to see it.");
    await offerRosterCatchUp(requestId);
  } finally {
    for (const key of SITE_LINK_KEYS) void qc.invalidateQueries({ queryKey: [key] });
  }
}
