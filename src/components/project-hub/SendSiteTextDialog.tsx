import { useEffect, useState } from "react";
import { format } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MessageSquare } from "lucide-react";
import { SendNextStepDialog } from "@/components/staffing/SendNextStepDialog";

/** Latest assignment text per person+location (new sends are on assignment_confirmations; older ones on site_checkin_tokens). Key: `${personnel_id}:${location_id}` */
export function useLastSiteTexts(locationIds: string[]) {
  const ids = [...new Set(locationIds)].sort();
  return useQuery({
    queryKey: ["site-texts", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const [sent, old] = await Promise.all([
        supabase.from("assignment_confirmations").select("personnel_id, location_id, sent_at").in("location_id", ids).not("sent_at", "is", null),
        supabase.from("site_checkin_tokens").select("personnel_id, location_id, created_at").in("location_id", ids),
      ]);
      if (sent.error) throw sent.error;
      if (old.error) throw old.error;
      const m: Record<string, string> = {};
      const note = (personnelId: string, locationId: string, at: string | null) => { const k = `${personnelId}:${locationId}`; if (at && (!m[k] || at > m[k])) m[k] = at; };
      for (const r of sent.data ?? []) note(r.personnel_id, r.location_id, new Date(r.sent_at as string).toISOString());
      for (const r of old.data ?? []) note(r.personnel_id, r.location_id, new Date(r.created_at as string).toISOString());
      return m;
    },
  });
}

export function TextedCaption({ at }: { at?: string }) {
  if (!at) return null;
  return <span className="text-[10px] text-muted-foreground">texted {format(new Date(at), "M/d")}</span>;
}

/**
 * "Text site details" from a roster. The message, who is skipped and the sending all live in the shared send window
 * (`SendNextStepDialog`, server action `next_step`); this only picks the site when the caller did not name one.
 */
export function SendSiteTextDialog({ open, onOpenChange, personnelIds, locationId, projectId }: {
  open: boolean; onOpenChange: (o: boolean) => void; personnelIds: string[];
  /** Fixed location. If omitted, pick from the person's sites in projectId. */
  locationId?: string; projectId?: string;
}) {
  const [locId, setLocId] = useState<string | undefined>(locationId || undefined);
  const { data: locOptions = [], isLoading } = useQuery({
    queryKey: ["site-text-locs", projectId, personnelIds],
    enabled: open && !locationId && personnelIds.length > 0,
    queryFn: async (): Promise<{ id: string; name: string }[]> => {
      const { data: asg, error } = await supabase.from("location_assignments").select("location_id").in("personnel_id", personnelIds).in("status", ["active", "pending"]);
      if (error) throw error;
      const lids = [...new Set((asg ?? []).map((a) => a.location_id))];
      if (!lids.length) return [];
      let q = supabase.from("project_locations").select("id, name").in("id", lids).neq("status", "closed");
      if (projectId) q = q.eq("project_id", projectId);
      const sites = await q.order("name");
      if (sites.error) throw sites.error;
      return sites.data ?? [];
    },
  });
  useEffect(() => { if (open) setLocId(locationId || undefined); }, [open, locationId]);
  useEffect(() => { if (!locationId && !locId && locOptions.length === 1) setLocId(locOptions[0].id); }, [locOptions, locId, locationId]);

  if (open && locId) return <SendNextStepDialog open locationId={locId} personnelIds={personnelIds} source="site_details" title="Text site details" onOpenChange={onOpenChange} />;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><MessageSquare className="h-4 w-4" />Text site details</DialogTitle></DialogHeader>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : locOptions.length === 0 ? <p className="text-sm text-muted-foreground">No assigned site found for {personnelIds.length === 1 ? "this person" : "these people"}.</p> : (
          <div className="space-y-1">
            <Label htmlFor="site-text-location">Site</Label>
            <Select value={locId} onValueChange={setLocId}>
              <SelectTrigger id="site-text-location" className="h-11"><SelectValue placeholder="Choose site" /></SelectTrigger>
              <SelectContent>{locOptions.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
