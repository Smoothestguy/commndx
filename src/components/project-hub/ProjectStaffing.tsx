import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Briefcase, MapPin, MapPinOff } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useProjectStaffing } from "@/hooks/useProjectStaffing";
import { linkRequestToSite } from "@/lib/linkRequestSite";
import { applicationsHref, staffingLine, staffingView, type StaffingRow } from "@/lib/projectStaffing";
import type { ProjectLocation } from "@/integrations/supabase/hooks/useProjectLocations";

// Project page → Staffing tab: a summary only. Reviewing and deciding stay in Staffing → Applications; the one
// action here is linking a request that has no site, and only after staff confirm.
const chip = "inline-flex items-center rounded-full border px-2 py-0.5 text-xs tabular-nums";

/** One compact line for the Locations tab (and Event overview) that opens the Staffing tab. */
export function StaffingLine({ projectId, onOpen }: { projectId: string; onOpen: () => void }) {
  const { data } = useProjectStaffing(projectId);
  const totals = useMemo(() => staffingView(data?.postings ?? [], [], []).totals, [data]);
  if (!data || totals.open + totals.fresh + totals.approved === 0) return null;
  return (
    <button type="button" onClick={onOpen} data-testid="staffing-line" className="flex min-h-11 w-full items-center gap-2 rounded-md border bg-card px-3 py-2 text-left text-sm hover:bg-muted/50">
      <Briefcase className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 break-words">{staffingLine(totals)}</span>
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">Staffing<ArrowRight className="h-4 w-4" /></span>
    </button>
  );
}

export function ProjectStaffingTab({ projectId, locations, canManage }: { projectId: string; locations: ProjectLocation[]; canManage: boolean }) {
  const qc = useQueryClient();
  const q = useProjectStaffing(projectId);
  const order = useMemo(() => locations.map((l) => l.id), [locations]);
  const view = useMemo(() => staffingView(q.data?.postings ?? [], q.data?.rosters ?? [], order), [q.data, order]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<{ row: StaffingRow; siteId: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const siteName = (id: string | null) => (id ? locations.find((l) => l.id === id)?.name ?? "Site" : "No site yet");
  const activeSites = locations.filter((l) => (l as { status?: string | null }).status !== "closed");
  const link = async () => {
    if (!confirm) return;
    setSaving(true);
    try { await linkRequestToSite(confirm.row.request_id, confirm.siteId, qc); toast.success("Linked to site"); }
    catch (e: any) { toast.error(e?.message || "Could not link the site"); }
    finally { setSaving(false); setConfirm(null); }
  };

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">Staffing could not load. <Button variant="link" className="h-auto p-0" onClick={() => void q.refetch()}>Retry</Button></p>;
  return (
    <section aria-label="Staffing" className="space-y-3" data-testid="project-staffing">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Briefcase className="h-4 w-4 text-primary" />Postings &amp; applications</h2>
        <span className="text-sm text-muted-foreground" data-testid="staffing-totals">{staffingLine(view.totals)}</span>
        <Link to={applicationsHref({ project: projectId })} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline sm:ml-auto">All applications for this project →</Link>
      </div>
      {!view.blocks.length && <p className="text-sm text-muted-foreground">No postings for this project yet. Start one from a site's Roster tab (Recruit for open slots) or in <Link to="/staffing/applications" className="text-primary hover:underline">Staffing</Link>.</p>}
      {view.blocks.map((b) => (
        <div key={b.locationId ?? "none"} className={`rounded-md border bg-card ${b.locationId ? "" : "border-warning/40"}`} data-testid="staffing-block">
          <div className="space-y-1.5 border-b px-3 py-2">
            <div className="flex items-start gap-2">
              {b.locationId ? <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <MapPinOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
              {b.locationId
                ? <Link to={`/projects/${projectId}/locations/${b.locationId}`} className="min-w-0 flex-1 break-words text-sm font-semibold hover:underline">{siteName(b.locationId)}</Link>
                : <h3 className="min-w-0 flex-1 text-sm font-semibold">No site yet</h3>}
              <Link to={applicationsHref({ project: projectId, location: b.locationId })} className="inline-flex shrink-0 items-center text-sm font-medium text-primary hover:underline" aria-label={`Review applications for ${siteName(b.locationId)}`}>Review →</Link>
            </div>
            <p className="flex flex-wrap gap-1.5 text-muted-foreground" data-testid="block-counts">
              <span className={chip}>{b.open} open {b.open === 1 ? "posting" : "postings"}</span>
              <span className={`${chip} ${b.fresh ? "border-primary/50 text-foreground" : ""}`}>{b.fresh} new</span>
              <span className={chip}>{b.needsInfo} needs info</span>
              <span className={chip}>{b.approved} approved</span>
              <span className={chip}>{b.pending} pending onboarding</span>
              {b.locationId && <span className={chip}>On roster: {b.rosterActive} active · {b.rosterPending} pending</span>}
            </p>
            {!b.locationId && <p className="text-xs text-muted-foreground">Approvals on these only reach the project roster until a site is picked. Nothing is linked automatically.</p>}
          </div>
          <ul className="divide-y">
            {b.postings.map((r) => (
              <li key={r.id} data-testid="posting-row">
                <Link to={applicationsHref({ posting: r.id })} className="block min-h-11 px-3 py-2 text-sm hover:bg-muted/50 xl:flex xl:items-center xl:gap-3">
                  <span className="line-clamp-2 min-w-0 break-words font-medium xl:flex-1" title={r.title} data-testid="posting-title">{r.title}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-muted-foreground xl:mt-0 xl:shrink-0 xl:justify-end">
                    <span className={`${chip} max-w-full ${r.location_id ? "" : "border-warning/50 text-warning"}`}><span className="truncate">{siteName(r.location_id)}</span></span>
                    {r.duplicate && <Badge variant="outline" className="border-warning/50 text-warning">Possible duplicate</Badge>}
                    {!r.is_open && <Badge variant="outline">Closed</Badge>}
                    <span className={`${chip} ${r.new ? "border-primary/50 text-foreground" : ""}`}>{r.new} new</span>
                    {r.needs_info > 0 && <span className={chip}>{r.needs_info} needs info</span>}
                    <span className={chip}>{r.approved} approved</span>
                    {r.pending_onboarding > 0 && <span className={chip}>{r.pending_onboarding} pending onboarding</span>}
                  </span>
                </Link>
                {!r.location_id && canManage && (activeSites.length ? <div className="flex items-center gap-2 px-3 pb-3">
                  <Select value={pick[r.request_id] || ""} onValueChange={(v) => setPick((p) => ({ ...p, [r.request_id]: v }))}>
                    <SelectTrigger aria-label={`Site for ${r.title}`} className="h-11 min-w-0 flex-1 sm:w-64 sm:flex-none"><SelectValue placeholder="Pick a site" /></SelectTrigger>
                    <SelectContent>{activeSites.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button variant="outline" className="h-11 shrink-0" disabled={!pick[r.request_id]} onClick={() => setConfirm({ row: r, siteId: pick[r.request_id] })}>Link to site</Button>
                </div> : <p className="px-3 pb-3 text-xs text-muted-foreground">Add a site to this project to link this request.</p>)}
              </li>
            ))}
          </ul>
        </div>
      ))}

      <AlertDialog open={!!confirm} onOpenChange={(v) => { if (!v && !saving) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Link this posting to {confirm ? siteName(confirm.siteId) : "the site"}?</AlertDialogTitle>
            <AlertDialogDescription>
              "{confirm?.row.title}" will belong to this site, and new approvals will land on its roster. If people are already approved, you will see who they are and choose whether to add them. Nobody is texted or emailed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={saving} onClick={(e) => { e.preventDefault(); void link(); }}>{saving ? "Linking…" : "Link to site"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
