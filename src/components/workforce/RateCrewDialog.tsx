import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useUserRole } from "@/hooks/useUserRole";
import { subscribeRateCrew, type RateCrewRequest } from "@/lib/rateCrewPrompt";
import { useProjectAssignmentRatings, useSaveCrewRatings } from "@/integrations/supabase/hooks/useWorkforce";
import { RatingStars } from "./RatingDialog";

type CrewRow = { personnel_id: string; assignment_id: string; name: string };
type Draft = { stars: number; noRehire: boolean; note: string };
const EMPTY: Draft = { stars: 0, noRehire: false, note: "" };

/** App-wide host: shows one "Rate this crew" screen per request, managers and admins only. */
export function RateCrewHost() {
  const { isAdmin, isManager } = useUserRole();
  const [queue, setQueue] = useState<RateCrewRequest[]>([]);
  useEffect(() => subscribeRateCrew((r) => setQueue((q) => [...q, r])), []);
  const current = queue[0];
  if (!current || !(isAdmin || isManager)) return null;
  return <RateCrewDialog key={`${current.projectId}:${(current.personnelIds ?? []).join(",")}:${queue.length}`} request={current} onClose={() => setQueue((q) => q.slice(1))} />;
}

function RateCrewDialog({ request, onClose }: { request: RateCrewRequest; onClose: () => void }) {
  const { projectId, personnelIds, auto } = request;
  const save = useSaveCrewRatings();
  const { data: rated, isLoading: ratedLoading } = useProjectAssignmentRatings(projectId);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const crew = useQuery({
    queryKey: ["rate-crew", projectId, (personnelIds ?? []).join(",")],
    queryFn: async () => {
      let q = supabase
        .from("personnel_project_assignments")
        .select("id, personnel_id, assigned_at, personnel ( first_name, last_name ), projects ( name )")
        .eq("project_id", projectId)
        .order("assigned_at", { ascending: false });
      if (personnelIds?.length) q = q.in("personnel_id", personnelIds);
      const { data, error } = await q;
      if (error) throw error;
      const seen = new Set<string>();
      const rows: CrewRow[] = [];
      for (const a of (data ?? []) as any[]) {
        if (!a.personnel_id || seen.has(a.personnel_id)) continue;
        seen.add(a.personnel_id);
        rows.push({ personnel_id: a.personnel_id, assignment_id: a.id, name: `${a.personnel?.first_name ?? ""} ${a.personnel?.last_name ?? ""}`.trim() || "Unnamed" });
      }
      rows.sort((a, b) => a.name.localeCompare(b.name));
      return { rows, projectName: ((data ?? [])[0] as any)?.projects?.name ?? null };
    },
  });

  const loading = crew.isLoading || ratedLoading;
  const all = crew.data?.rows ?? [];
  const toRate = useMemo(() => all.filter((r) => !rated?.byPersonnel.has(r.personnel_id)), [all, rated]);
  const done = useMemo(() => all.filter((r) => rated?.byPersonnel.has(r.personnel_id)), [all, rated]);
  const projectName = request.projectName ?? crew.data?.projectName ?? "this project";

  // A prompt that opened on its own stays out of the way when nobody is left to rate.
  useEffect(() => {
    if (auto && !loading && toRate.length === 0) onClose();
  }, [auto, loading, toRate.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading || (auto && toRate.length === 0)) return null;

  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? EMPTY), ...patch } }));
  const ratings = toRate
    .map((r) => ({ r, d: drafts[r.personnel_id] ?? EMPTY }))
    .filter(({ d }) => d.stars > 0)
    .map(({ r, d }) => ({ personnel_id: r.personnel_id, assignment_id: r.assignment_id, overall: d.stars, would_rehire: !d.noRehire, notes: d.note.trim() || null }));

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !save.isPending) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col">
        <DialogHeader>
          <DialogTitle>Rate this crew</DialogTitle>
          <DialogDescription>
            {projectName}. Tap the stars. 4 or better puts a worker on the bench so they are recalled first.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 flex-1 space-y-2 overflow-y-auto px-1">
          {toRate.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{all.length ? "Everyone on this crew has been rated." : "No crew on this project yet."}</p>}
          {toRate.map((r) => {
            const d = drafts[r.personnel_id] ?? EMPTY;
            return (
              <div key={r.personnel_id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-medium">{r.name}</span>
                  <div className="flex">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-label={`${r.name}: ${n} star${n === 1 ? "" : "s"}`}
                        aria-pressed={d.stars === n}
                        className="flex h-11 w-10 items-center justify-center"
                        onClick={() => set(r.personnel_id, { stars: d.stars === n ? 0 : n })}
                      >
                        <Star className={cn("h-7 w-7", n <= d.stars ? "fill-warning text-warning" : "text-muted-foreground/50")} />
                      </button>
                    ))}
                  </div>
                </div>
                {d.stars > 0 && (
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <label className="flex shrink-0 items-center gap-2 text-sm">
                      <Switch checked={d.noRehire} onCheckedChange={(v) => set(r.personnel_id, { noRehire: v })} aria-label={`${r.name}: would not rehire`} />
                      <span className={d.noRehire ? "text-destructive" : "text-muted-foreground"}>Would not rehire</span>
                    </label>
                    <Input value={d.note} onChange={(e) => set(r.personnel_id, { note: e.target.value })} placeholder="Note (optional)" maxLength={200} className="h-9" aria-label={`${r.name}: note`} />
                  </div>
                )}
              </div>
            );
          })}
          {done.length > 0 && (
            <div className="pt-1">
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Already rated</div>
              {done.map((r) => (
                <div key={r.personnel_id} className="flex items-center justify-between py-1 text-sm text-muted-foreground">
                  <span className="truncate">{r.name}</span>
                  <RatingStars value={rated?.byPersonnel.get(r.personnel_id)?.average ?? null} />
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>{toRate.length ? "Skip" : "Close"}</Button>
          {toRate.length > 0 && (
            <Button
              disabled={!ratings.length || save.isPending}
              onClick={async () => {
                await save.mutateAsync({ project_id: projectId, ratings });
                onClose();
              }}
            >
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save {ratings.length || ""} rating{ratings.length === 1 ? "" : "s"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
