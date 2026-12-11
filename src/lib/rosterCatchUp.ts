import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/** A request that just got a site: offer to place its already-approved people there (preview first, nothing is sent). */
export async function offerRosterCatchUp(requestId: string): Promise<boolean> {
  try {
    const { data: preview } = await (supabase as any).rpc("request_roster_backfill", { p_request_id: requestId, p_dry_run: true });
    const active = (preview?.added_active ?? []) as string[], pending = (preview?.added_pending ?? []) as string[];
    const n = active.length + pending.length;
    if (!preview?.ok || n === 0) return false;
    const names = [...active, ...pending];
    const ok = window.confirm(`${n} already-approved ${n === 1 ? "person is" : "people are"} not on the ${preview.location_name} roster yet:\n\n${names.slice(0, 25).join(", ")}${names.length > 25 ? ` and ${names.length - 25} more` : ""}\n\nAdd them now? ${active.length} go on the roster right away, ${pending.length} wait as Pending onboarding. Nobody is texted or emailed.`);
    if (!ok) return false;
    const { data: done, error } = await (supabase as any).rpc("request_roster_backfill", { p_request_id: requestId, p_dry_run: false });
    if (error) throw error;
    toast.success(`Added ${(done?.added_active?.length ?? 0) + (done?.added_pending?.length ?? 0)} to the ${preview.location_name} roster`);
    if (done?.skipped_full?.length) toast.warning(`${done.skipped_full.length} not added: that position is full at this site`);
    return true;
  } catch (e: any) {
    toast.error(e?.message || "Could not add the approved people to the site roster");
    return false;
  }
}
