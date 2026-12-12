import { ShiftCrew } from "./ShiftCrew";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Briefcase, MapPin, MapPinOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { usePersonKinds, agencyLabel, agenciesAmong, matchesAgency } from "@/lib/personKind";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SizeSummary } from "@/components/personnel/SizeSummary";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CHECKIN_LABEL } from "@/lib/checkin";
import { linkRequestToSite } from "@/lib/linkRequestSite";
import { applicationsHref, staffingLine } from "@/lib/projectStaffing";
import { sizesLabel } from "@/lib/sizeCounts";
import { assignedView, readSegment, recruitingView, saveSegment, type PApp, type PAssignment, type PeopleSegment, type PPosting, type PostingRow } from "@/lib/projectPeople";
import { EditPostingButton } from "@/components/staffing/PostingFinder";
import type { ProjectLocation } from "@/integrations/supabase/hooks/useProjectLocations";

const AssignToSiteDialog = lazy(() => import("@/components/staffing/AssignToSiteDialog").then((m) => ({ default: m.AssignToSiteDialog })));

// Project People tab: Recruiting | Assigned. Recruiting is the postings and applications per site (people already on
// a site roster are not listed there); Assigned is the current site rosters. Decisions still happen in the
// Recruiting center; here staff can only link a request to a site (after confirming) and assign an already approved person.
const chip = "inline-flex items-center rounded-full border px-2 py-0.5 text-xs tabular-nums";
const pages = async <T,>(run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> => {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) { const r = await run(from, from + 999); if (r.error) throw r.error; out.push(...(r.data ?? [])); if ((r.data ?? []).length < 1000) return out; }
};

function useProjectPeople(projectId: string, siteIds: string[], withRecruiting: boolean) {
  return useQuery({
    queryKey: ["project-people", projectId, siteIds, withRecruiting], enabled: !!projectId, staleTime: 30_000,
    queryFn: async () => {
      const db = supabase as any;
      let postings: PPosting[] = [], apps: PApp[] = [];
      if (withRecruiting) {
        const p = await db.from("job_postings").select("id, is_open, project_task_orders!inner(id, title, project_id, location_id)").eq("project_task_orders.project_id", projectId);
        if (p.error) throw p.error;
        postings = (p.data ?? []).map((r: any) => ({ id: r.id, is_open: !!r.is_open, title: r.project_task_orders?.title || "Posting", request_id: r.project_task_orders?.id, location_id: r.project_task_orders?.location_id ?? null }));
        const ids = postings.map((x) => x.id);
        if (ids.length) {
          const rows = await pages<any>((from, to) => db.from("applications").select("id, job_posting_id, status, applicant_id, submitted_at, created_at, applicants(first_name, last_name)").in("job_posting_id", ids).order("id").range(from, to));
          apps = rows.map((a) => ({ id: a.id, job_posting_id: a.job_posting_id, status: a.status, applicant_id: a.applicant_id, submitted_at: a.submitted_at, created_at: a.created_at, first_name: a.applicants?.first_name, last_name: a.applicants?.last_name }));
        }
      }
      let assignments: PAssignment[] = [];
      if (siteIds.length) {
        const rows = await pages<any>((from, to) => db.from("location_assignments").select("id, personnel_id, location_id, status, role_label, source_application_id, personnel:personnel_id(first_name, last_name, applicant_id, shirt_size, boot_size)")
          .in("location_id", siteIds).in("status", ["active", "pending"]).order("id").range(from, to));
        const ck = await db.from("assignment_checkins").select("location_assignment_id, status, start_at").in("location_id", siteIds).neq("status", "cancelled").order("start_at", { ascending: false }).limit(2000);
        if (ck.error) throw ck.error;
        const latest = new Map<string, string>();
        for (const c of ck.data ?? []) if (!latest.has(c.location_assignment_id)) latest.set(c.location_assignment_id, c.status);
        assignments = rows.map((a) => ({ id: a.id, personnel_id: a.personnel_id, location_id: a.location_id, status: a.status, role_label: a.role_label, source_application_id: a.source_application_id,
          applicant_id: a.personnel?.applicant_id, first_name: a.personnel?.first_name, last_name: a.personnel?.last_name, shirt_size: a.personnel?.shirt_size, boot_size: a.personnel?.boot_size, checkin: latest.get(a.id) ?? null }));
      }
      return { postings, apps, assignments };
    },
  });
}

/** One compact line for the Locations tab and Event overview; opens People → Recruiting. Same query and rules as the tab, so the numbers agree. */
export function PostingsLine({ projectId, locations, onOpen, compact }: { projectId: string; locations: ProjectLocation[]; onOpen: () => void; compact?: boolean }) {
  const siteIds = useMemo(() => locations.map((l) => l.id).sort(), [locations]);
  const q = useProjectPeople(projectId, siteIds, true);
  const totals = useMemo(() => recruitingView(q.data?.postings ?? [], q.data?.apps ?? [], q.data?.assignments ?? [], []).totals, [q.data]);
  if (!q.data || totals.open + totals.fresh + totals.approved === 0) return null;
  if (compact) return (
    <button type="button" onClick={onOpen} data-testid="staffing-line" title="Open People" className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap hover:bg-muted/50">
      <Briefcase className="h-3.5 w-3.5 shrink-0 text-primary" />{staffingLine(totals)}<ArrowRight className="h-3 w-3 text-primary" />
    </button>
  );
  return (
    <button type="button" onClick={onOpen} data-testid="staffing-line" className="flex min-h-11 w-full items-center gap-2 rounded-md border bg-card px-3 py-2 text-left text-sm hover:bg-muted/50">
      <Briefcase className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 break-words">{staffingLine(totals)}</span>
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">People<ArrowRight className="h-4 w-4" /></span>
    </button>
  );
}

const tone: Record<string, string> = { checked_in: "text-success border-success/40", kept: "text-success border-success/40", cant_make_it: "text-destructive border-destructive/40", unassigned_no_checkin: "text-destructive border-destructive/40" };

function PersonRow({ a, agency }: { a: PAssignment; agency?: string | null }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm" data-testid="assigned-person">
      <Link to={`/personnel/${a.personnel_id}`} className="min-w-0 flex-1 basis-40 break-words font-medium hover:underline">{[a.first_name, a.last_name].filter(Boolean).join(" ") || "Person"}</Link>
      {a.role_label && <span className="text-muted-foreground">{a.role_label}</span>}
      {agency && <Badge variant="outline" className="max-w-full whitespace-normal break-words font-normal" data-testid="assigned-agency">{agency}</Badge>}
      <span className="text-xs text-muted-foreground" data-testid="assigned-sizes">{sizesLabel(a) || "No sizes"}</span>
      {a.checkin && <Badge variant="outline" className={`font-normal ${tone[a.checkin] ?? ""}`}>{CHECKIN_LABEL[a.checkin] ?? a.checkin}</Badge>}
    </li>
  );
}

export function ProjectPeopleTab({ projectId, locations, canManage, start, children }: { projectId: string; locations: ProjectLocation[]; canManage: boolean; start?: PeopleSegment; children?: ReactNode }) {
  const qc = useQueryClient();
  const [segment, setSegment] = useState<PeopleSegment>(() => (canManage ? start ?? readSegment() : "assigned"));
  const [pick, setPick] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<{ row: PostingRow; siteId: string } | null>(null);
  const [assignFor, setAssignFor] = useState<{ id: string; name: string } | null>(null);
  const siteIds = useMemo(() => locations.map((l) => l.id).sort(), [locations]);
  const order = useMemo(() => locations.map((l) => l.id), [locations]);
  const q = useProjectPeople(projectId, siteIds, canManage);
  const recruiting = useMemo(() => recruitingView(q.data?.postings ?? [], q.data?.apps ?? [], q.data?.assignments ?? [], order), [q.data, order]);
  const kinds = usePersonKinds().data;
  const [agencyFilter, setAgencyFilter] = useState("all");
  const agencyNames = useMemo(() => agenciesAmong((q.data?.assignments ?? []).filter((x) => x.status === "active" || x.status === "pending").map((x) => x.personnel_id), kinds), [q.data, kinds]);
  const assignedAll = useMemo(() => assignedView(q.data?.assignments ?? [], order), [q.data, order]);
  const assigned = useMemo(() => (agencyFilter === "all" ? assignedAll : assignedView((q.data?.assignments ?? []).filter((x) => matchesAgency(x.personnel_id, agencyFilter, kinds)), order)), [assignedAll, agencyFilter, q.data, kinds, order]);
  const siteName = (id: string | null) => (id ? locations.find((l) => l.id === id)?.name ?? "Site" : "No site yet");
  const activeSites = locations.filter((l) => (l as { status?: string | null }).status !== "closed");
  const choose = (s: PeopleSegment) => { setSegment(s); saveSegment(s); };
  const n = (v: number) => (q.isLoading ? "…" : String(v));
  const roster = (id: string | null) => assignedAll.blocks.find((b) => b.locationId === id);
  const link = async () => {
    if (!confirm) return;
    setSaving(true);
    try { await linkRequestToSite(confirm.row.request_id, confirm.siteId, qc); toast.success("Linked to site"); }
    catch (e: any) { toast.error(e?.message || "Could not link the site"); }
    finally { setSaving(false); setConfirm(null); }
  };
  const tab = (value: PeopleSegment, label: string, count: number) => (
    <button type="button" role="tab" aria-selected={segment === value} onClick={() => choose(value)} data-testid={`people-${value}`}
      className={`min-h-11 flex-1 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none sm:min-w-40 ${segment === value ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}>
      {label} <span className="tabular-nums">{n(count)}</span>
    </button>
  );

  return (
    <div className="space-y-4">
      {canManage && <div role="tablist" aria-label="People" className="flex w-full gap-1 rounded-lg bg-muted p-1 sm:w-max">
        {tab("recruiting", "Recruiting", recruiting.total)}
        {tab("assigned", "Assigned", assignedAll.total)}
      </div>}
      {q.isError && <p role="alert" className="text-sm text-destructive">People could not load. <Button variant="link" className="h-auto p-0" onClick={() => void q.refetch()}>Retry</Button></p>}

      {segment === "recruiting" && canManage && <section aria-label="Postings & applications" className="space-y-3" data-testid="people-recruiting-panel">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Briefcase className="h-4 w-4 text-primary" />Postings &amp; applications</h2>
          {!q.isLoading && <span className="text-sm text-muted-foreground" data-testid="staffing-totals">{staffingLine(recruiting.totals)}</span>}
          <Link to={applicationsHref({ project: projectId })} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline sm:ml-auto">All applications for this project →</Link>
        </div>
        {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !recruiting.blocks.length ? (
          <p className="text-sm text-muted-foreground">No open postings for this project. Start one from a site's Roster tab (Recruit for open slots) or in the <Link to="/staffing/applications" className="text-primary hover:underline">Recruiting center</Link>.</p>
        ) : recruiting.blocks.map((b) => (
          <div key={b.locationId ?? "none"} className={`rounded-md border bg-card ${b.locationId ? "" : "border-warning/40"}`} data-testid="recruiting-block">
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
                {b.locationId && <span className={chip}>On roster: {roster(b.locationId)?.active.length ?? 0} active · {roster(b.locationId)?.pending.length ?? 0} pending</span>}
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
                      <span className={`${chip} ${r.fresh ? "border-primary/50 text-foreground" : ""}`}>{r.fresh} new</span>
                      {r.needsInfo > 0 && <span className={chip}>{r.needsInfo} needs info</span>}
                      <span className={chip}>{r.approved} approved</span>
                      {r.pending > 0 && <span className={chip}>{r.pending} pending onboarding</span>}
                    </span>
                  </Link>
                  <div className="flex px-3 pb-2"><EditPostingButton taskOrderId={r.request_id} title={r.title} className="h-11 sm:h-9" /></div>
                  {!r.location_id && (activeSites.length ? <div className="flex items-center gap-2 px-3 pb-3">
                    <Select value={pick[r.request_id] || ""} onValueChange={(v) => setPick((p) => ({ ...p, [r.request_id]: v }))}>
                      <SelectTrigger aria-label={`Site for ${r.title}`} className="h-11 min-w-0 flex-1 sm:w-64 sm:flex-none"><SelectValue placeholder="Pick a site" /></SelectTrigger>
                      <SelectContent>{activeSites.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Button variant="outline" className="h-11 shrink-0" disabled={!pick[r.request_id]} onClick={() => setConfirm({ row: r, siteId: pick[r.request_id] })}>Link to site</Button>
                  </div> : <p className="px-3 pb-3 text-xs text-muted-foreground">Add a site to this project to link this request.</p>)}
                  {r.unassigned.length > 0 && <ul className="mx-3 mb-3 space-y-1 rounded-md bg-muted/40 p-2 text-sm">
                    {r.unassigned.map((u) => (
                      <li key={u.applicationId} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="approved-unassigned">
                        <span className="min-w-0 flex-1 basis-40 break-words font-medium">{u.name}</span>
                        <Badge variant="outline" className="font-normal">Approved – not assigned</Badge>
                        <Button size="sm" variant="outline" className="h-9" onClick={() => setAssignFor({ id: u.applicationId, name: u.name })}>Assign to site</Button>
                      </li>
                    ))}
                  </ul>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>}

      {segment === "assigned" && <div className="space-y-6" data-testid="people-assigned-panel">
        {agencyNames.length > 0 && <Select value={agencyFilter} onValueChange={setAgencyFilter}><SelectTrigger className="min-h-11 w-full sm:w-64" aria-label="Filter assigned people by agency"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All agencies and FRG</SelectItem>{agencyNames.map((n) => <SelectItem key={n} value={n}>Agency: {n}</SelectItem>)}<SelectItem value="none">Not agency personnel</SelectItem></SelectContent></Select>}
        <section aria-label="Assigned by site" className="space-y-3">
          {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !assigned.blocks.length ? <p className="text-sm text-muted-foreground">{agencyFilter === "all" ? "Nobody is on a site roster yet." : "Nobody matches this agency filter."}</p> : assigned.blocks.map((b) => (
            <div key={b.locationId} className="rounded-md border bg-card" data-testid="assigned-block">
              <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2 text-sm font-semibold">
                <MapPin className="h-4 w-4 shrink-0 text-primary" />
                <Link to={`/projects/${projectId}/locations/${b.locationId}`} className="min-w-0 break-words hover:underline">{siteName(b.locationId)}</Link>
                <span className="font-normal text-muted-foreground">{b.active.length} active{b.pending.length ? ` · ${b.pending.length} pending onboarding` : ""}</span>
              </h3>
              <div className="px-3 pt-2"><SizeSummary people={[...b.active, ...b.pending]} /></div>
              <div className="px-3 pt-2"><ShiftCrew locationId={b.locationId} canWrite={canManage} /></div>
              <ul className="divide-y">{b.active.map((a) => <PersonRow key={a.id} a={a} agency={agencyLabel(kinds?.[a.personnel_id])} />)}</ul>
              {b.pending.length > 0 && <>
                <p className="border-t bg-muted/40 px-3 py-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Pending onboarding</p>
                <ul className="divide-y">{b.pending.map((a) => <PersonRow key={a.id} a={a} agency={agencyLabel(kinds?.[a.personnel_id])} />)}</ul>
              </>}
            </div>
          ))}
        </section>
        {children}
      </div>}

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

      {assignFor && canManage && <Suspense fallback={null}><AssignToSiteDialog open applicationId={assignFor.id} name={assignFor.name} onOpenChange={(v) => { if (!v) { setAssignFor(null); void qc.invalidateQueries({ queryKey: ["project-people"] }); } }} /></Suspense>}
    </div>
  );
}
