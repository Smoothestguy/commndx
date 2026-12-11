import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, MapPin, MapPinOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SizeSummary } from "@/components/personnel/SizeSummary";
import { postingHref } from "@/hooks/useOpenPostings";
import { CHECKIN_LABEL } from "@/lib/checkin";
import { linkRequestToSite } from "@/lib/linkRequestSite";
import { sizesLabel } from "@/lib/sizeCounts";
import { assignedView, readSegment, recruitingCounts, recruitingView, saveSegment, type PApp, type PAssignment, type PeopleSegment, type PPosting, type PostingRow } from "@/lib/projectPeople";
import type { ProjectLocation } from "@/integrations/supabase/hooks/useProjectLocations";

const AssignToSiteDialog = lazy(() => import("@/components/staffing/AssignToSiteDialog").then((m) => ({ default: m.AssignToSiteDialog })));

// Project People tab: Recruiting | Assigned. Recruiting is the postings and applications per site (people already on
// a site roster are not listed there); Assigned is the current site rosters. Decisions still happen in the
// Recruiting center; here staff can only link a request to a site and assign an already approved person.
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

const tone: Record<string, string> = { checked_in: "text-success border-success/40", kept: "text-success border-success/40", cant_make_it: "text-destructive border-destructive/40", unassigned_no_checkin: "text-destructive border-destructive/40" };

function PersonRow({ a }: { a: PAssignment }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm" data-testid="assigned-person">
      <Link to={`/personnel/${a.personnel_id}`} className="min-w-0 flex-1 basis-40 break-words font-medium hover:underline">{[a.first_name, a.last_name].filter(Boolean).join(" ") || "Person"}</Link>
      {a.role_label && <span className="text-muted-foreground">{a.role_label}</span>}
      <span className="text-xs text-muted-foreground" data-testid="assigned-sizes">{sizesLabel(a) || "No sizes"}</span>
      {a.checkin && <Badge variant="outline" className={`font-normal ${tone[a.checkin] ?? ""}`}>{CHECKIN_LABEL[a.checkin] ?? a.checkin}</Badge>}
    </li>
  );
}

export function ProjectPeopleTab({ projectId, locations, canManage, children }: { projectId: string; locations: ProjectLocation[]; canManage: boolean; children?: ReactNode }) {
  const qc = useQueryClient();
  const [segment, setSegment] = useState<PeopleSegment>(() => (canManage ? readSegment() : "assigned"));
  const [pick, setPick] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [assignFor, setAssignFor] = useState<{ id: string; name: string } | null>(null);
  const siteIds = useMemo(() => locations.map((l) => l.id).sort(), [locations]);
  const order = useMemo(() => locations.map((l) => l.id), [locations]);
  const q = useProjectPeople(projectId, siteIds, canManage);
  const recruiting = useMemo(() => recruitingView(q.data?.postings ?? [], q.data?.apps ?? [], q.data?.assignments ?? [], order), [q.data, order]);
  const assigned = useMemo(() => assignedView(q.data?.assignments ?? [], order), [q.data, order]);
  const siteName = (id: string | null) => (id ? locations.find((l) => l.id === id)?.name ?? "Site" : "No site yet");
  const activeSites = locations.filter((l) => (l as { status?: string | null }).status !== "closed");
  const choose = (s: PeopleSegment) => { setSegment(s); saveSegment(s); };
  const n = (v: number) => (q.isLoading ? "…" : String(v));
  const link = async (r: PostingRow) => {
    const site = pick[r.request_id]; if (!site) return;
    setSaving(r.request_id);
    try { await linkRequestToSite(r.request_id, site, qc); toast.success("Linked to site"); }
    catch (e: any) { toast.error(e?.message || "Could not link the site"); }
    finally { setSaving(null); }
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
        {tab("assigned", "Assigned", assigned.total)}
      </div>}
      {q.isError && <p role="alert" className="text-sm text-destructive">People could not load. <Button variant="link" className="h-auto p-0" onClick={() => void q.refetch()}>Retry</Button></p>}

      {segment === "recruiting" && canManage && <section aria-label="Postings & applications" className="space-y-3" data-testid="people-recruiting-panel">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Briefcase className="h-4 w-4 text-primary" />Postings &amp; applications</h2>
        {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !recruiting.blocks.length ? (
          <p className="text-sm text-muted-foreground">No open postings for this project. Start one from a site's Roster tab (Recruit for open slots) or in the <Link to="/staffing/applications" className="text-primary hover:underline">Recruiting center</Link>.</p>
        ) : recruiting.blocks.map((b) => (
          <div key={b.locationId ?? "none"} className={`rounded-md border bg-card ${b.locationId ? "" : "border-warning/40"}`} data-testid="recruiting-block">
            <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2 text-sm font-semibold">
              {b.locationId ? <MapPin className="h-4 w-4 shrink-0 text-primary" /> : <MapPinOff className="h-4 w-4 shrink-0 text-warning" />}
              <span className="min-w-0 break-words">{siteName(b.locationId)}</span>
              <span className="font-normal text-muted-foreground" data-testid="block-counts">{recruitingCounts(b)}</span>
            </h3>
            <ul className="divide-y">
              {b.postings.map((r) => (
                <li key={r.id} className="space-y-2 px-3 py-2 text-sm" data-testid="posting-row">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <span className="min-w-0 flex-1 basis-56 break-words font-medium">{r.title}</span>
                    {r.duplicate && <Badge variant="outline" className="border-warning/50 text-warning">Duplicate</Badge>}
                    {!r.is_open && <Badge variant="outline">Closed</Badge>}
                    <Link to={postingHref(r.id)} className="inline-flex min-h-9 items-center text-primary hover:underline">Review →</Link>
                  </div>
                  <p className="text-xs text-muted-foreground">{recruitingCounts(r)}</p>
                  {!r.location_id && (activeSites.length ? <div className="flex flex-wrap items-center gap-2">
                    <Select value={pick[r.request_id] || ""} onValueChange={(v) => setPick((p) => ({ ...p, [r.request_id]: v }))}>
                      <SelectTrigger aria-label={`Site for ${r.title}`} className="h-11 w-full sm:w-64"><SelectValue placeholder="Pick a site" /></SelectTrigger>
                      <SelectContent>{activeSites.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Button className="h-11" disabled={!pick[r.request_id] || saving === r.request_id} onClick={() => void link(r)}>{saving === r.request_id ? "Linking…" : "Link to site"}</Button>
                  </div> : <p className="text-xs text-muted-foreground">Add a site to this project to link this request.</p>)}
                  {r.unassigned.length > 0 && <ul className="space-y-1 rounded-md bg-muted/40 p-2">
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
        <section aria-label="Assigned by site" className="space-y-3">
          {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !assigned.blocks.length ? <p className="text-sm text-muted-foreground">Nobody is on a site roster yet.</p> : assigned.blocks.map((b) => (
            <div key={b.locationId} className="rounded-md border bg-card" data-testid="assigned-block">
              <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2 text-sm font-semibold">
                <MapPin className="h-4 w-4 shrink-0 text-primary" />
                <Link to={`/projects/${projectId}/locations/${b.locationId}`} className="min-w-0 break-words hover:underline">{siteName(b.locationId)}</Link>
                <span className="font-normal text-muted-foreground">{b.active.length} active{b.pending.length ? ` · ${b.pending.length} pending onboarding` : ""}</span>
              </h3>
              <div className="px-3 pt-2"><SizeSummary people={[...b.active, ...b.pending]} /></div>
              <ul className="divide-y">{b.active.map((a) => <PersonRow key={a.id} a={a} />)}</ul>
              {b.pending.length > 0 && <>
                <p className="border-t bg-muted/40 px-3 py-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Pending onboarding</p>
                <ul className="divide-y">{b.pending.map((a) => <PersonRow key={a.id} a={a} />)}</ul>
              </>}
            </div>
          ))}
        </section>
        {children}
      </div>}

      {assignFor && canManage && <Suspense fallback={null}><AssignToSiteDialog open applicationId={assignFor.id} name={assignFor.name} onOpenChange={(v) => { if (!v) { setAssignFor(null); void qc.invalidateQueries({ queryKey: ["project-people"] }); } }} /></Suspense>}
    </div>
  );
}
