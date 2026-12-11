import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Car, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Rule } from "@/lib/travelPay";

// Settings → Travel time (admins only). Off until the owner turns it on. One company rule, plus overrides per project
// or site (an override replaces the company rule there, including switching travel time off for that place).
type Saved = Rule & { id: string; project?: { name: string } | null; location?: { name: string } | null };
type Draft = { enabled: boolean; threshold_minutes: string; pay_basis: Rule["pay_basis"]; rate_source: Rule["rate_source"]; travel_rate: string; daily_cap_hours: string };
const blank: Draft = { enabled: false, threshold_minutes: "60", pay_basis: "over_threshold", rate_source: "own", travel_rate: "", daily_cap_hours: "" };
const toDraft = (r?: Saved | null): Draft => r ? { enabled: r.enabled, threshold_minutes: String(r.threshold_minutes), pay_basis: r.pay_basis, rate_source: r.rate_source, travel_rate: r.travel_rate != null ? String(r.travel_rate) : "", daily_cap_hours: r.daily_cap_hours != null ? String(r.daily_cap_hours) : "" } : blank;
/** What is wrong with a rule before saving, or null. */
export function ruleProblem(d: Draft): string | null {
  const th = Number(d.threshold_minutes);
  if (!Number.isInteger(th) || th < 0 || th > 600) return "Threshold must be 0 to 600 minutes.";
  if (d.rate_source === "travel" && !(Number(d.travel_rate) > 0)) return "Enter the travel rate per hour.";
  if (d.daily_cap_hours !== "" && !(Number(d.daily_cap_hours) > 0 && Number(d.daily_cap_hours) <= 24)) return "Daily cap must be between 0 and 24 hours, or empty for no cap.";
  return null;
}
const tbl = () => (supabase as any).from("travel_pay_rules");
const selectCls = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function RuleForm({ id, draft, onChange }: { id: string; draft: Draft; onChange: (d: Draft) => void }) {
  const set = (p: Partial<Draft>) => onChange({ ...draft, ...p });
  return <div className="grid gap-3 sm:grid-cols-2">
    <label className="flex min-h-11 items-center gap-3 sm:col-span-2"><Switch checked={draft.enabled} onCheckedChange={(v) => set({ enabled: v })} aria-label="Travel time on" data-testid={`${id}-enabled`} /><span className="text-sm font-medium">{draft.enabled ? "Travel time is on" : "Travel time is off"}</span></label>
    <div className="space-y-1"><Label htmlFor={`${id}-th`}>Eligible when one-way commute is over (minutes)</Label><Input id={`${id}-th`} inputMode="numeric" value={draft.threshold_minutes} onChange={(e) => set({ threshold_minutes: e.target.value })} /><p className="text-xs text-muted-foreground">Compared with the estimate from the person's home address.</p></div>
    <div className="space-y-1"><Label htmlFor={`${id}-basis`}>Pay basis</Label><select id={`${id}-basis`} className={selectCls} value={draft.pay_basis} onChange={(e) => set({ pay_basis: e.target.value as Rule["pay_basis"] })}><option value="over_threshold">Minutes over the threshold</option><option value="full">Full travel time</option></select></div>
    <div className="space-y-1"><Label htmlFor={`${id}-rate`}>Rate</Label><select id={`${id}-rate`} className={selectCls} value={draft.rate_source} onChange={(e) => set({ rate_source: e.target.value as Rule["rate_source"] })}><option value="own">The person's own rate</option><option value="travel">A separate travel rate</option></select></div>
    {draft.rate_source === "travel" && <div className="space-y-1"><Label htmlFor={`${id}-tr`}>Travel rate ($ per hour)</Label><Input id={`${id}-tr`} inputMode="decimal" value={draft.travel_rate} onChange={(e) => set({ travel_rate: e.target.value })} /></div>}
    <div className="space-y-1"><Label htmlFor={`${id}-cap`}>Daily cap (hours, both directions)</Label><Input id={`${id}-cap`} inputMode="decimal" placeholder="No cap" value={draft.daily_cap_hours} onChange={(e) => set({ daily_cap_hours: e.target.value })} /></div>
  </div>;
}

export function TravelPaySettings() {
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ["travel-pay-rules"], queryFn: async () => {
    const { data, error } = await tbl().select("*, project:project_id(name), location:location_id(name)").order("created_at");
    if (error) throw error;
    return (data ?? []) as Saved[];
  } });
  const company = rules.data?.find((r) => r.scope === "company") ?? null;
  const overrides = (rules.data ?? []).filter((r) => r.scope !== "company");
  const [draft, setDraft] = useState<Draft>(blank);
  useEffect(() => { if (rules.data) setDraft(toDraft(company)); }, [rules.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // New override: pick a project, then optionally one of its sites.
  const [adding, setAdding] = useState(false);
  const [projectId, setProjectId] = useState(""), [locationId, setLocationId] = useState("");
  const [over, setOver] = useState<Draft>({ ...blank, enabled: true });
  const projects = useQuery({ queryKey: ["travel-pay-projects"], enabled: adding, queryFn: async () => { const { data, error } = await supabase.from("projects").select("id,name").order("name").limit(500); if (error) throw error; return data ?? []; } });
  const sites = useQuery({ queryKey: ["travel-pay-sites", projectId], enabled: adding && !!projectId, queryFn: async () => { const { data, error } = await (supabase as any).from("project_locations").select("id,name").eq("project_id", projectId).order("name"); if (error) throw error; return (data ?? []) as { id: string; name: string }[]; } });

  const save = useMutation({
    mutationFn: async (o: { id?: string; draft: Draft; target?: { scope: Rule["scope"]; project_id: string | null; location_id: string | null } }) => {
      const bad = ruleProblem(o.draft);
      if (bad) throw new Error(bad);
      const { data: u } = await supabase.auth.getUser();
      const row = { enabled: o.draft.enabled, threshold_minutes: Number(o.draft.threshold_minutes), pay_basis: o.draft.pay_basis, rate_source: o.draft.rate_source,
        travel_rate: o.draft.rate_source === "travel" ? Number(o.draft.travel_rate) : null, daily_cap_hours: o.draft.daily_cap_hours === "" ? null : Number(o.draft.daily_cap_hours), updated_by: u.user?.id ?? null, updated_at: new Date().toISOString() };
      const res = o.id ? await tbl().update(row).eq("id", o.id).select("id") : await tbl().insert({ ...row, ...(o.target ?? { scope: "company", project_id: null, location_id: null }) }).select("id");
      if (res.error) throw res.error;
      if (!res.data?.length) throw new Error("Only an admin can change travel time.");
    },
    onSuccess: () => { toast.success("Travel time saved"); setAdding(false); setProjectId(""); setLocationId(""); void qc.invalidateQueries({ queryKey: ["travel-pay-rules"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Could not save travel time"),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await tbl().delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Override removed"); void qc.invalidateQueries({ queryKey: ["travel-pay-rules"] }); },
    onError: () => toast.error("Could not remove the override"),
  });
  const summary = (r: Saved) => !r.enabled ? "Off here" : `Over ${r.threshold_minutes} min · ${r.pay_basis === "full" ? "full travel time" : "minutes over threshold"} · ${r.rate_source === "travel" ? `$${Number(r.travel_rate).toFixed(2)}/h travel rate` : "own rate"}${r.daily_cap_hours != null ? ` · cap ${r.daily_cap_hours} h/day` : ""}`;

  return <Card className="overflow-hidden" data-testid="travel-pay-settings">
    <CardHeader className="border-b bg-muted/30">
      <CardTitle className="flex items-center gap-2 text-lg"><Car className="h-5 w-5" />Travel time</CardTitle>
      <CardDescription>Internal only: workers never see this or anything about pay. Everyone's commute times are logged; where this is on, trips of people whose one-way commute is over the threshold appear for staff as Travel lines marked Pending. Kept apart from worked hours; counts only after staff approve each trip.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-5 pt-5">
      <RuleForm id="travel-company" draft={draft} onChange={setDraft} />
      <Button className="h-10" disabled={save.isPending || rules.isLoading} onClick={() => save.mutate({ id: company?.id, draft })} data-testid="travel-save">Save travel time</Button>
      <div className="space-y-2 border-t pt-4">
        <p className="text-sm font-medium">Overrides per project or site</p>
        {!overrides.length && <p className="text-sm text-muted-foreground">None. Every project and site follows the rule above.</p>}
        <ul className="space-y-1">{overrides.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm" data-testid="travel-override">
          <span className="min-w-0 flex-1 break-words"><b>{r.scope === "project" ? r.project?.name ?? "Project" : r.location?.name ?? "Site"}</b> <span className="text-muted-foreground">({r.scope === "project" ? "project" : "site"}) · {summary(r)}</span></span>
          <Button size="icon" variant="ghost" className="h-9 w-9" aria-label="Remove override" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button>
        </li>)}</ul>
        {adding ? <div className="space-y-3 rounded-md border p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="travel-over-project">Project</Label><select id="travel-over-project" className={selectCls} value={projectId} onChange={(e) => { setProjectId(e.target.value); setLocationId(""); }}><option value="">Choose a project</option>{(projects.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div className="space-y-1"><Label htmlFor="travel-over-site">Site</Label><select id="travel-over-site" className={selectCls} value={locationId} disabled={!projectId} onChange={(e) => setLocationId(e.target.value)}><option value="">Whole project</option>{(sites.data ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
          </div>
          <RuleForm id="travel-over" draft={over} onChange={setOver} />
          <div className="flex gap-2"><Button variant="outline" className="h-10" onClick={() => setAdding(false)}>Cancel</Button><Button className="h-10" disabled={!projectId || save.isPending} onClick={() => save.mutate({ draft: over, target: locationId ? { scope: "location", project_id: null, location_id: locationId } : { scope: "project", project_id: projectId, location_id: null } })}>Save override</Button></div>
        </div> : <Button variant="outline" className="h-10" onClick={() => setAdding(true)}>Add override</Button>}
      </div>
    </CardContent>
  </Card>;
}
