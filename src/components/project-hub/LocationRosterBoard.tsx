import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Copy, Loader2, MoreHorizontal, UserPlus, UserSearch } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TaskOrderWizard } from "@/components/staffing/TaskOrderWizard";
import { supabase } from "@/integrations/supabase/client";
import { postingHref, useOpenPostings } from "@/hooks/useOpenPostings";
import { ONBOARDING_LABEL } from "@/lib/applicationTabs";
import { openSlots } from "@/lib/approvalPlacement";
import { createPersonnelOnboardingToken, getCurrentPersonnelOnboardingLink } from "@/lib/personnelOnboardingLink";
import { onboardingLink } from "@/lib/onboardingLinks";
import { rosterGroups, UNASSIGNED_POSITION } from "@/lib/rosterGroups";
import { cn } from "@/lib/utils";
import { type LocationAssignment, type LocationStaffingSummary, useLocationPending, useResolvePending } from "@/integrations/supabase/hooks/useLocationStaffing";

/** Copies the person's onboarding link only; nothing is texted or emailed. */
export async function copyOnboardingLink(personnelId: string, name: string) {
  try {
    let link = await getCurrentPersonnelOnboardingLink(personnelId);
    if (!link) {
      const { data: p, error } = await supabase.from("personnel").select("id, email, first_name, last_name").eq("id", personnelId).single();
      if (error) throw error;
      const token = await createPersonnelOnboardingToken({ id: p.id, email: p.email ?? "", first_name: p.first_name ?? "", last_name: p.last_name ?? "" });
      link = onboardingLink(token.token, window.location.origin);
    }
    await navigator.clipboard.writeText(link);
    toast.success(`Onboarding link for ${name} copied. Nothing was sent.`);
  } catch (e: any) {
    toast.error(e?.message || "Could not get the onboarding link. Open their profile to share it.");
  }
}

/**
 * A site's positions: positions with filled/needed, the people waiting on onboarding, and recruiting for open slots.
 * The day list below keeps every existing action (assign, change position, end assignment, confirmations).
 */
export function LocationRosterBoard({ projectId, locationId, locationName, summary, assignments, canWrite, onAssign }: {
  projectId: string; locationId: string; locationName: string; summary?: LocationStaffingSummary; assignments: LocationAssignment[]; canWrite: boolean; onAssign?: (role?: string) => void;
}) {
  const { data: pending = [] } = useLocationPending(locationId);
  const { data: postings = [] } = useOpenPostings(canWrite ? projectId : undefined, locationId);
  const resolve = useResolvePending();
  const [recruit, setRecruit] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [copying, setCopying] = useState<string | null>(null);
  const groups = rosterGroups(summary?.byRole ?? {}, assignments.filter((a) => !a.demobilized), pending);
  const slots = openSlots(summary?.byRole ?? {});
  const openTotal = slots.reduce((n, s) => n + s.open, 0);

  const copyLink = async (personnelId: string, name: string) => { setCopying(personnelId); try { await copyOnboardingLink(personnelId, name); } finally { setCopying(null); } };

  return (
    <section aria-label="Positions" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Positions</h2>
        <span className="text-sm text-muted-foreground">Staffed {summary?.assigned ?? 0}/{summary?.needed ?? 0}{pending.length > 0 && ` · ${pending.length} pending onboarding`}</span>
        {canWrite && <div className="ml-auto flex flex-wrap gap-2">
          {onAssign && <Button size="sm" variant="outline" onClick={() => onAssign()}><UserPlus className="mr-1 h-4 w-4" />Assign</Button>}
          <Button size="sm" onClick={() => (postings.length ? setRecruit(true) : setWizard(true))}><UserSearch className="mr-1 h-4 w-4" />Recruit for open slots{openTotal > 0 && ` (${openTotal})`}</Button>
        </div>}
      </div>

      {groups.length === 0 ? <p className="text-sm text-muted-foreground">No positions or people yet. Add positions under Positions &amp; task orders, or assign people.</p> : (
        <ul className="divide-y rounded-md border bg-card">
          {groups.map((g) => {
            const full = g.needed > 0 && g.filled >= g.needed;
            return (
              <li key={g.label}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                    <span className="min-w-0 flex-1 truncate font-medium">{g.label}</span>
                    {g.pending > 0 && <Badge variant="outline" className="border-warning/50 text-warning">{g.pending} pending</Badge>}
                    <span className={cn("tabular-nums font-semibold", g.label === UNASSIGNED_POSITION ? "text-muted-foreground" : full ? "text-success" : "text-warning")} data-testid="position-fill">
                      {g.label === UNASSIGNED_POSITION ? g.filled : `${g.filled}/${g.needed}`}
                    </span>
                  </summary>
                  <div className="px-3 pb-3 pl-9 text-sm">
                    {g.people.length === 0 ? <p className="text-muted-foreground">No one on the roster for this position yet.</p> : (
                      <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                        {g.people.map((a) => <li key={a.id}><Link to={`/personnel/${a.personnel_id}`} className="hover:text-primary hover:underline">{[a.personnel?.first_name, a.personnel?.last_name].filter(Boolean).join(" ") || "Unknown"}</Link></li>)}
                      </ul>
                    )}
                    {canWrite && onAssign && g.label !== UNASSIGNED_POSITION && g.needed > g.filled + g.pending && <Button size="sm" variant="link" className="mt-1 h-auto p-0" onClick={() => onAssign(g.label)}>Assign someone as {g.label}</Button>}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {pending.length > 0 && (
        <section aria-label="Pending onboarding" className="rounded-md border border-warning/40 bg-warning/5">
          <h3 className="flex items-center gap-2 border-b border-warning/30 px-3 py-2 text-sm font-semibold">Pending onboarding<Badge variant="secondary">{pending.length}</Badge></h3>
          <p className="px-3 pt-2 text-xs text-muted-foreground">Approved for this site. They join the roster on their own when onboarding is finished; until then they are not counted, texted or able to clock in.</p>
          <ul className="divide-y divide-warning/20">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm" data-testid="pending-person">
                <Link to={`/personnel/${p.personnel_id}`} className="min-w-0 basis-full truncate font-medium hover:text-primary hover:underline sm:flex-1 sm:basis-0">{p.name}</Link>
                <span className="text-muted-foreground">{p.role_label || UNASSIGNED_POSITION}</span>
                <Badge variant="outline" className="whitespace-nowrap">{ONBOARDING_LABEL[p.stage]}</Badge>
                {canWrite && <>
                  <Button size="sm" variant="outline" className="min-h-9" disabled={copying === p.personnel_id} onClick={() => void copyLink(p.personnel_id, p.name)}>
                    {copying === p.personnel_id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Copy className="mr-1 h-3.5 w-3.5" />}Copy onboarding link
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Actions for ${p.name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => { if (window.confirm(`Put ${p.name} on the roster now, before onboarding is finished? They will count as staffed and can be texted and clock in.`)) resolve.mutate({ id: p.id, location_id: locationId, action: "activate" }); }}>Put on roster now…</DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive" onClick={() => { if (window.confirm(`Remove ${p.name} from ${locationName}? Their approval and project roster entry stay.`)) resolve.mutate({ id: p.id, location_id: locationId, action: "remove" }); }}>Remove from this site…</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={recruit} onOpenChange={setRecruit}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Recruit for {locationName}</DialogTitle>
            <DialogDescription>{postings.length === 1 ? "This site already has an open posting." : `This site already has ${postings.length} open postings.`} Use it, or start a new staffing request for the open slots.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {postings.map((p) => (
              <li key={p.id}><Button asChild variant="outline" className="h-auto min-h-11 w-full justify-between whitespace-normal text-left">
                <Link to={postingHref(p.id)}><span className="min-w-0 truncate">Open existing posting: {p.title}</span><span className="shrink-0 text-xs text-muted-foreground">{p.newCount} new · {p.approvedCount} approved</span></Link>
              </Button></li>
            ))}
          </ul>
          <DialogFooter><Button variant="ghost" onClick={() => setRecruit(false)}>Cancel</Button><Button onClick={() => { setRecruit(false); setWizard(true); }}>New staffing request</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      {canWrite && <TaskOrderWizard open={wizard} onOpenChange={setWizard} mode="create" defaultProjectId={projectId} defaultLocationId={locationId} defaultPositions={slots.map((s) => ({ label: s.label, headcount: s.open }))} />}
    </section>
  );
}
