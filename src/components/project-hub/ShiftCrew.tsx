import { useMemo, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { useSessionState } from "@/hooks/useSessionState";
import { useLocationAssignments, useSetShift, useSiteShifts, type LocationAssignment } from "@/integrations/supabase/hooks/useLocationStaffing";
import { CREW_SHORT, crewCounts, crewGroups, crewOf, shiftLabel, type CrewFilter, type CrewKey, type ShiftKey } from "@/lib/shiftCrew";

const nameOf = (a: LocationAssignment) => [a.personnel?.first_name, a.personnel?.last_name].filter(Boolean).join(" ") || "Unnamed";

/**
 * Day crew / night crew for one site: every active person with a Day / Night control (admins and managers), bulk
 * "Set shift", three groups with counts and a filter chip each. Setting a shift never sends a text; the server logs
 * who changed it. Check-in, leave-by and roster alerts read the same field on their next run.
 */
export function ShiftCrew({ locationId, canWrite }: { locationId: string; canWrite: boolean }) {
  const { data: assignments = [], isLoading } = useLocationAssignments(locationId);
  const shifts = useSiteShifts(locationId);
  const setShift = useSetShift();
  const [filter, setFilter] = useSessionState<CrewFilter>(`shift-crew:${locationId}:filter`, "all");
  const [opened, setOpened] = useState<boolean | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const people = useMemo(() => assignments.filter((a) => !a.demobilized).sort((a, b) => nameOf(a).localeCompare(nameOf(b))), [assignments]);
  const options = shifts.data ?? [];
  const hasNight = options.some((s) => s.key === "night");
  const counts = crewCounts(people, (a) => a.shift_choice);
  const groups = crewGroups(people, (a) => a.shift_choice, hasNight).filter((g) => filter === "all" || g.key === filter);
  const selected = sel.filter((id) => people.some((a) => a.id === id));
  const open = opened ?? counts.unset > 0;
  const busy = setShift.isPending;
  const save = (ids: string[], shift: ShiftKey) => setShift.mutate({ location_id: locationId, ids, shift }, { onSuccess: () => setSel([]) });
  if (isLoading || !people.length) return null;

  const chips: [CrewFilter, string, number][] = [["all", "All", people.length], ...(counts.unset ? [["unset", CREW_SHORT.unset, counts.unset] as [CrewFilter, string, number]] : []),
    ["day", CREW_SHORT.day, counts.day], ...(hasNight || counts.night ? [["night", CREW_SHORT.night, counts.night] as [CrewFilter, string, number]] : [])];
  const pick = chips.some(([k]) => k === filter) ? filter : "all";

  return (
    <details className="group rounded-md border bg-card" open={open} onToggle={(e) => setOpened((e.target as HTMLDetailsElement).open)} data-testid="shift-crew">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-sm font-semibold">
        <ChevronRight className="h-4 w-4 shrink-0 group-open:rotate-90" />Shifts
        <span className="font-normal text-muted-foreground" data-testid="shift-counts">
          {counts.unset > 0 && <span className="text-warning">Not set {counts.unset} · </span>}Day {counts.day}{(hasNight || counts.night > 0) && ` · Night ${counts.night}`}
        </span>
      </summary>
      <div className="space-y-3 border-t p-3">
        <div role="group" aria-label="Filter by shift" className="flex flex-wrap gap-2">
          {chips.map(([key, label, n]) => (
            <Button key={key} type="button" size="sm" variant={pick === key ? "default" : "outline"} aria-pressed={pick === key} className="min-h-10" onClick={() => setFilter(key)} data-chip={key}>{label} {n}</Button>
          ))}
        </div>
        {shifts.error && <p role="alert" className="text-xs text-destructive">Shift times could not be loaded.</p>}
        {!shifts.isLoading && !shifts.error && !hasNight && <p className="text-xs text-muted-foreground" data-testid="no-night-hint">Add night shift times in site settings to use a night crew.</p>}
        {canWrite && selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-2" data-testid="shift-bulk">
            <span className="text-sm">{selected.length} selected · Set shift →</span>
            {options.map((s) => <Button key={s.key} size="sm" className="min-h-10" disabled={busy} onClick={() => save(selected, s.key)}>{s.key === "day" ? "Day" : "Night"}</Button>)}
            <Button size="sm" variant="ghost" className="min-h-10" disabled={busy} onClick={() => setSel([])}>Clear</Button>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          </div>
        )}
        {canWrite && <p className="text-xs text-muted-foreground">Setting a shift sends no text.</p>}
        {(pick === "all" ? groups : groups.filter((g) => g.key === pick)).map((g) => (
          <section key={g.key} className="rounded-md border" data-crew={g.key} aria-label={g.label}>
            <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5">
              {canWrite && g.items.length > 0 && <Checkbox aria-label={`Select all ${g.label}`} checked={g.items.every((a) => selected.includes(a.id))}
                onCheckedChange={(v) => setSel((s) => (v ? [...new Set([...s, ...g.items.map((a) => a.id)])] : s.filter((id) => !g.items.some((a) => a.id === id))))} />}
              <h3 className={cn("text-sm font-semibold", g.key === "unset" && "text-warning")}>{g.label} · {g.items.length}</h3>
            </div>
            {g.items.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">Nobody yet.</p> : (
              <ul className="divide-y">
                {g.items.map((a) => {
                  const name = nameOf(a), mine: CrewKey = crewOf(a.shift_choice), current = options.find((s) => s.key === mine);
                  return (
                    <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2" data-person={a.personnel_id}>
                      {canWrite && <Checkbox aria-label={`Select ${name}`} checked={selected.includes(a.id)} onCheckedChange={(v) => setSel((s) => (v ? [...s, a.id] : s.filter((x) => x !== a.id)))} />}
                      <p className="min-w-0 flex-1 basis-40 truncate text-sm font-medium">{name}{a.role_label && <span className="font-normal text-muted-foreground"> · {a.role_label}</span>}</p>
                      {canWrite ? (
                        <div role="group" aria-label={`Shift for ${name}`} className="inline-flex max-w-full flex-wrap rounded-md border p-0.5">
                          {options.map((s) => (
                            <Button key={s.key} type="button" size="sm" variant={mine === s.key ? "default" : "ghost"} aria-pressed={mine === s.key} disabled={busy}
                              className="min-h-10 whitespace-nowrap px-2.5" onClick={() => { if (mine !== s.key) save([a.id], s.key); }}>{shiftLabel(s)}</Button>
                          ))}
                          {mine === "night" && !hasNight && <Badge variant="outline" className="m-1">Night</Badge>}
                        </div>
                      ) : <Badge variant="outline" className="whitespace-nowrap" data-testid="shift-readonly">{current ? shiftLabel(current) : CREW_SHORT[mine]}</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
    </details>
  );
}
