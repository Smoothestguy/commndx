import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPinOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { needsSiteRequests } from "@/lib/needsSite";
import { offerRosterCatchUp } from "@/lib/rosterCatchUp";

/** Staffing requests that have no site yet. Picking one links the request, then offers (with a preview) to place its approved people. Nothing is sent. */
export function NeedsSiteList() {
  const qc = useQueryClient();
  const [pick, setPick] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const { data = [], isError, refetch } = useQuery({
    queryKey: ["requests-needing-site"],
    queryFn: async () => {
      const { data: rows, error } = await (supabase as any).from("project_task_orders")
        .select("id, title, project_id, location_id, projects!inner(name, deleted_at, archived_at, status, stage), job_postings(is_open)")
        .is("location_id", null);
      if (error) throw error;
      const projectIds = [...new Set((rows ?? []).map((r: any) => r.project_id))] as string[];
      if (!projectIds.length) return [];
      const sites = await supabase.from("project_locations").select("id, name, project_id, status").in("project_id", projectIds).eq("status", "active");
      if (sites.error) throw sites.error;
      return needsSiteRequests(rows ?? [], (sites.data ?? []) as any);
    },
  });
  if (isError) return <p role="alert" className="text-sm text-destructive">The "Needs a site" list could not load. <Button variant="link" className="h-auto p-0" onClick={() => void refetch()}>Retry</Button></p>;
  if (!data.length) return null;
  const save = async (id: string) => {
    const site = pick[id]; if (!site) return;
    setSaving(id);
    try {
      const { data: done, error } = await (supabase as any).from("project_task_orders").update({ location_id: site }).eq("id", id).is("location_id", null).select("id");
      if (error) throw error;
      if (!done?.length) throw new Error("This request already has a site. Refresh to see it.");
      toast.success("Site saved");
      await offerRosterCatchUp(id);
    } catch (e: any) {
      toast.error(e?.message || "Could not save the site");
    } finally {
      setSaving(null);
      for (const key of ["requests-needing-site", "open-postings", "task-orders", "job-postings", "location-staffing", "location-pending", "location-assignments"]) void qc.invalidateQueries({ queryKey: [key] });
    }
  };
  return (
    <section aria-label="Needs a site" className="rounded-md border border-warning/40 bg-card">
      <h2 className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold"><MapPinOff className="h-4 w-4 text-warning" />Needs a site<Badge variant="secondary">{data.length}</Badge><span className="font-normal text-muted-foreground">Approvals on these only reach the project roster until a site is picked.</span></h2>
      <ul className="divide-y">
        {data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 basis-48"><span className="block break-words font-medium">{r.title}</span><span className="text-muted-foreground">{r.project_name}{r.open ? "" : " · posting closed"}</span></span>
            <Select value={pick[r.id] || ""} onValueChange={(v) => setPick((p) => ({ ...p, [r.id]: v }))}>
              <SelectTrigger aria-label={`Site for ${r.title}`} className="h-11 w-full sm:w-64"><SelectValue placeholder="Pick a site" /></SelectTrigger>
              <SelectContent>{r.sites.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
            <Button className="h-11" disabled={!pick[r.id] || saving === r.id} onClick={() => void save(r.id)}>{saving === r.id ? "Saving…" : "Save site"}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
