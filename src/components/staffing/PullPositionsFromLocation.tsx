import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { positionsFromLocation, type PulledPosition } from "@/lib/pullPositions";

interface Props {
  projectId: string;
  rateBrackets: { id: string; name: string }[];
  existingLabels: string[];
  onPull: (positions: PulledPosition[]) => void;
}

/** Offered only when one of the project's locations already lists positions needed. */
export function PullPositionsFromLocation({ projectId, rateBrackets, existingLabels, onPull }: Props) {
  const [locationId, setLocationId] = useState("");
  const { data: locations = [] } = useQuery({
    queryKey: ["project-location-needs", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      // Role and headcount only: the bill rate is deliberately not read here.
      const { data, error } = await supabase
        .from("location_requirements")
        .select("role_label, headcount_needed, project_locations!inner(id, name, project_id)")
        .eq("project_locations.project_id", projectId)
        .gt("headcount_needed", 0);
      if (error) throw error;
      const byLocation = new Map<string, { id: string; name: string; needs: { role_label: string; headcount_needed: number }[] }>();
      for (const row of (data ?? []) as any[]) {
        const loc = row.project_locations;
        if (!byLocation.has(loc.id)) byLocation.set(loc.id, { id: loc.id, name: loc.name, needs: [] });
        byLocation.get(loc.id)!.needs.push({ role_label: row.role_label, headcount_needed: row.headcount_needed });
      }
      return [...byLocation.values()].sort((a, b) => a.name.localeCompare(b.name));
    },
  });
  if (!locations.length) return null;
  const selected = locations.find((l) => l.id === locationId);

  const pull = () => {
    if (!selected) return;
    const added = positionsFromLocation(selected.needs, rateBrackets, existingLabels);
    if (!added.length) { toast.info("Those positions are already on this posting."); return; }
    onPull(added);
    toast.success(`${added.length} position${added.length === 1 ? "" : "s"} added. Enter the pay for each one — the location's bill rate is not pay.`);
  };

  return (
    <div className="rounded-md border border-dashed p-3 space-y-2" data-testid="pull-positions">
      <p className="text-sm font-medium">Pull positions from location</p>
      <p className="text-xs text-muted-foreground">Copies each role and headcount. Pay is left empty for you to enter — the location's bill rate is not pay.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={locationId} onValueChange={setLocationId}>
          <SelectTrigger className="sm:flex-1" aria-label="Location to pull positions from">
            <SelectValue placeholder="Choose a location…" />
          </SelectTrigger>
          <SelectContent>
            {locations.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.name} — {l.needs.map((n) => `${n.role_label} ×${n.headcount_needed}`).join(", ")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" onClick={pull} disabled={!selected}>
          <Download className="h-4 w-4 mr-1" /> Pull positions
        </Button>
      </div>
    </div>
  );
}
