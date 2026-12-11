import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Loader2, MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useResolvePending, useUnassignPersonnel } from "@/integrations/supabase/hooks/useLocationStaffing";
import { ASK_MANAGER, isRoleRefusal, requireDecider } from "@/lib/askManager";
import { PLACEMENT_KEYS, placementMessage, type PlacementResult } from "@/lib/approvalPlacement";
import { formatLocalDate } from "@/lib/dateUtils";
import { siteLabel } from "@/lib/siteLabel";
import { SendNextStepDialog } from "@/components/staffing/SendNextStepDialog";

interface SiteRow { id: string; name: string; project_id: string; project_name: string | null; mobe_date: string | null; headcount: number; pending: number; on: boolean; group: "posting" | "project" | "other" }
interface CurrentRow { assignment_id: string; location_id: string; name: string; status: "active" | "pending" }
interface Options {
  allowed: boolean; found?: boolean; approved?: boolean; personnel_id?: string | null; onboarded?: boolean;
  project_name?: string | null; sites?: SiteRow[]; current?: CurrentRow[];
}
type AssignResult = PlacementResult & { reason?: string; personnel_id?: string };
export interface AssignPerson { applicationId: string; name: string }
/** People now on the site roster (pending, active or already there) can be sent their next step. */
const ON_SITE = ["pending", "active", "already"];

const GROUPS: { key: SiteRow["group"]; title: (project?: string | null) => string }[] = [
  { key: "posting", title: () => "This posting's site" },
  { key: "project", title: (p) => `Other open sites on ${p || "the same project"}` },
  { key: "other", title: () => "Other projects" },
];

const refusal = (r: AssignResult) =>
  r.reason === "not_approved" ? "Approve first. Only approved applicants can be put on a site."
  : r.reason === "no_worker" ? "This person has no worker record yet. Finish the approval first."
  : r.reason === "site_closed" ? `${r.location_name ?? "That site"} is closed. Nothing was changed.`
  : r.reason === "project_closed" ? `${r.project_name ?? "That project"} is closed. Nothing was changed.`
  : "That site could not be used. Nothing was changed.";

/** Puts approved applicants on a site through the same placement rule approval uses. Nothing is sent on its own: after
 *  assigning, staff are shown each person's next step and choose Send or Skip. `others` assigns more people to the same site. */
export function AssignToSiteDialog({ applicationId, name, others = [], open, onOpenChange }: { applicationId: string; name: string; others?: AssignPerson[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const bulk = others.length > 0;
  const [nextStep, setNextStep] = useState<{ locationId: string; personnelIds: string[] } | null>(null);
  const queryClient = useQueryClient();
  const [confirmSite, setConfirmSite] = useState<SiteRow | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<CurrentRow | null>(null);
  const unassign = useUnassignPersonnel();
  const resolvePending = useResolvePending();

  const options = useQuery({
    queryKey: ["assign-site-options", applicationId],
    enabled: open,
    // Headcounts and who is on which site change under other people's hands: ask again every time the window opens.
    staleTime: 0, refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("application_site_options", { p_application_id: applicationId });
      if (error) throw error;
      return data as Options;
    },
  });
  const refresh = () => {
    for (const key of PLACEMENT_KEYS) void queryClient.invalidateQueries({ queryKey: [key] });
    void queryClient.invalidateQueries({ queryKey: ["applications-phone", "extras"] });
    void queryClient.invalidateQueries({ queryKey: ["assign-site-options", applicationId] });
  };

  const assign = useMutation({
    mutationFn: async ({ site, confirmed }: { site: SiteRow; confirmed: boolean }) => {
      await requireDecider();
      const run = async (id: string) => {
        const { data, error } = await (supabase as any).rpc("assign_application_to_site", { p_application_id: id, p_location_id: site.id, p_confirm_other_project: confirmed });
        if (error) throw error;
        return (data ?? { ok: false }) as AssignResult;
      };
      const result = await run(applicationId);
      // The first person decides whether staff must confirm another project; the rest follow only once that is settled.
      const rest: { person: AssignPerson; result: AssignResult }[] = [];
      if (result.ok || result.reason !== "other_project") for (const person of others) rest.push({ person, result: await run(person.applicationId) });
      return { site, result, rest };
    },
    onSuccess: ({ site, result, rest }) => {
      if (!result.ok && result.reason === "other_project") { setConfirmSite(site); return; }
      setConfirmSite(null);
      const all = [{ person: { applicationId, name }, result }, ...rest];
      for (const { person, result: r } of all) {
        if (!r.ok) { toast.error(`${person.name}: ${r.reason === "other_project" ? "applied to a different project. Assign them on their own to confirm." : refusal(r)}`); continue; }
        const message = placementMessage(r);
        if (message?.warn) toast.warning(`${person.name}: ${message.text}`); else if (!bulk) toast.success(`${person.name}: ${message?.text ?? "added"}. Nothing was sent yet.`);
      }
      const placed = all.filter(({ result: r }) => r.ok && r.personnel_id && ON_SITE.includes(r.site_status ?? ""));
      if (bulk && placed.length) toast.success(`${placed.length} of ${all.length} on the ${site.name} roster. Nothing was sent yet.`);
      refresh();
      // The assignment is saved either way; the next step is only offered, never sent on its own.
      if (placed.length) setNextStep({ locationId: site.id, personnelIds: placed.map(({ result: r }) => r.personnel_id!) });
    },
    onError: (e) => { refresh(); if (isRoleRefusal(e)) { if ((e as Error)?.name !== "AskManagerError") toast.error(ASK_MANAGER); } else toast.error((e as Error)?.message || "Could not assign. Check the roster before trying again."); },
  });

  const remove = (row: CurrentRow) => {
    const done = { onSuccess: () => { setConfirmRemove(null); refresh(); } };
    // The same two actions the site Roster uses: active people are unassigned, pending people are taken off the site.
    if (row.status === "pending") resolvePending.mutate({ id: row.assignment_id, location_id: row.location_id, action: "remove" }, done);
    else unassign.mutate({ id: row.assignment_id, location_id: row.location_id }, done);
  };

  const data = options.data;
  const sites = data?.sites ?? [];
  const busy = assign.isPending || unassign.isPending || resolvePending.isPending;

  if (nextStep) return <SendNextStepDialog open locationId={nextStep.locationId} personnelIds={nextStep.personnelIds} onOpenChange={(v) => { if (!v) { setNextStep(null); if (bulk) onOpenChange(false); } }} />;
  const label = bulk ? `${others.length + 1} people: ${[name, ...others.map((o) => o.name)].slice(0, 4).join(", ")}${others.length > 3 ? "…" : ""}` : name;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6" data-testid="assign-site-dialog">
        <DialogHeader className="text-left">
          <DialogTitle>Assign to site</DialogTitle>
          <DialogDescription className="break-words">{label}. Nothing is sent on its own: after assigning you can review and send their next step, or skip.</DialogDescription>
        </DialogHeader>

        {options.isLoading ? <div className="space-y-2">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-14 w-full" />)}</div>
          : options.error ? <p role="alert" className="text-sm text-destructive">Sites could not load. <Button variant="link" className="h-auto p-0" onClick={() => void options.refetch()}>Retry</Button></p>
          : !data?.allowed ? <p className="text-sm text-muted-foreground" data-testid="assign-ask-manager">{ASK_MANAGER}</p>
          : !data.approved ? <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" data-testid="assign-approve-first"><strong>Approve first.</strong> Only approved applicants can be put on a site, and assigning never approves anyone.</p>
          : !data.personnel_id ? <p className="rounded-md border p-3 text-sm text-muted-foreground">This person has no worker record yet. Finish the approval first.</p>
          : (
            <div className="space-y-4">
              {!data.onboarded && <p className="text-xs text-muted-foreground">Onboarding is not finished, so they will show as <strong>pending</strong> on the site until it is.</p>}

              {!bulk && (data.current?.length ?? 0) > 0 && (
                <section aria-label="Current sites" className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">On now</h3>
                  {data.current!.map((c) => (
                    <div key={c.assignment_id} className="rounded-md border p-2">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="min-w-0 flex-1 basis-40 break-words text-sm">{siteLabel(c.name, 60)}{c.status === "pending" && <Badge variant="outline" className="ml-2 text-[10px] font-normal">pending</Badge>}</span>
                        {confirmRemove?.assignment_id !== c.assignment_id && data.personnel_id && <Button variant="ghost" className="h-11 shrink-0 sm:h-9" disabled={busy} onClick={() => setNextStep({ locationId: c.location_id, personnelIds: [data.personnel_id!] })}>Send next step</Button>}
                        {confirmRemove?.assignment_id !== c.assignment_id && <Button variant="ghost" className="h-11 shrink-0 text-destructive sm:h-9" disabled={busy} onClick={() => setConfirmRemove(c)}>Unassign…</Button>}
                      </div>
                      {confirmRemove?.assignment_id === c.assignment_id && (
                        <div className="mt-2 space-y-2 rounded-md bg-muted p-2 text-sm" data-testid="unassign-confirm">
                          <p>{name} will be <strong>unassigned from project</strong> site {siteLabel(c.name, 60)}. Their approval and history stay. No text or email is sent.</p>
                          <div className="flex gap-2">
                            <Button variant="destructive" className="h-11 flex-1 sm:h-9" disabled={busy} onClick={() => remove(c)}>{busy ? "Working…" : "Unassign"}</Button>
                            <Button variant="outline" className="h-11 flex-1 sm:h-9" disabled={busy} onClick={() => setConfirmRemove(null)}>Cancel</Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">Adding a site keeps the ones above. Unassign any they should leave.</p>
                </section>
              )}

              {sites.length === 0 && <p className="text-sm text-muted-foreground">There are no open sites.</p>}
              {GROUPS.map((g) => {
                const rows = sites.filter((s) => s.group === g.key);
                if (!rows.length) return null;
                return (
                  <section key={g.key} aria-label={g.title(data.project_name)} className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.title(data.project_name)}</h3>
                    {rows.map((s) => (
                      <div key={s.id}>
                        <button type="button" disabled={(s.on && !bulk) || busy} aria-label={`Assign to ${s.name}`} onClick={() => (s.group === "other" ? setConfirmSite(s) : assign.mutate({ site: s, confirmed: false }))}
                          className="flex min-h-14 w-full items-center gap-3 rounded-md border p-3 text-left hover:bg-muted disabled:opacity-60">
                          <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm font-medium">{siteLabel(s.name, 60)}</span>
                            <span className="block text-xs text-muted-foreground">
                              {[g.key === "other" ? s.project_name : null, s.mobe_date ? `Mobe ${formatLocalDate(s.mobe_date, "MMM d, yyyy")}` : "No mobe date", `${s.headcount} on site${s.pending ? ` + ${s.pending} pending` : ""}`].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          {s.on && !bulk ? <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><Check className="h-4 w-4" />On it</span>
                            : assign.isPending && assign.variables?.site.id === s.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : null}
                        </button>
                        {confirmSite?.id === s.id && (
                          <div className="mt-2 space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" data-testid="other-project-confirm">
                            <p>This site belongs to <strong>{s.project_name || "another project"}</strong>, not the posting's project{data.project_name ? ` (${data.project_name})` : ""}. {bulk ? "They" : name} will also be added to that project's roster.</p>
                            <div className="flex gap-2">
                              <Button className="h-11 flex-1 sm:h-9" disabled={busy} onClick={() => assign.mutate({ site: s, confirmed: true })}>{assign.isPending ? "Assigning…" : "Assign anyway"}</Button>
                              <Button variant="outline" className="h-11 flex-1 sm:h-9" disabled={busy} onClick={() => setConfirmSite(null)}>Cancel</Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}
