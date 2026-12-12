import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowLeft, ChevronRight, Loader2, MapPin, MoreVertical, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { APP_TABS, type AppTab } from "@/lib/applicationTabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PHONE_APPLICATIONS_KEY, usePhoneApplicationCounts, usePhoneApplicationDetail, usePhoneApplicationPage, type PhoneApplicationCard, type PhoneScope } from "@/hooks/usePhoneApplications";
import { useApplicantThumbs, useApplicationCardExtras } from "@/hooks/useApplicationCardExtras";
import { useUserRole } from "@/hooks/useUserRole";
import { PHONE_DEFAULT_SIZE, PHONE_SIZE_KEY, pageWindow, readPageSize, savePageSize } from "@/lib/pageSize";
import { siteChips } from "@/lib/siteLabel";
import { ApplicantAvatar } from "@/components/staffing/ApplicantAvatar";
import { PageSizeBar } from "@/components/staffing/PageSizeBar";
import { cn } from "@/lib/utils";
import { PostingFinder } from "@/components/staffing/PostingFinder";
import { useApplicantSortFilter } from "@/hooks/useApplicantSortFilter";
import { SortFilterControl, SortFilterChips } from "@/components/staffing/SortFilterControl";

// The full application screen is heavy: its code loads after the first cards are on screen.
const loadDetail = () => import("@/components/staffing/ApplicationDetailDialog");
const ApplicationDetailDialog = lazy(() => loadDetail().then((m) => ({ default: m.ApplicationDetailDialog })));
const AssignToSiteDialog = lazy(() => import("@/components/staffing/AssignToSiteDialog").then((m) => ({ default: m.AssignToSiteDialog })));

const ago = (a: PhoneApplicationCard) => { const at = a.submitted_at || a.created_at; return at ? `${formatDistanceToNowStrict(new Date(at))} ago` : ""; };

/** Phone applicants list: one page of light cards (20 unless this phone chose another size), photos and site chips batched per page, counts and search on the server, full application only when a card is opened. */
export function PhoneApplications({ postingId: routePosting }: { postingId?: string }) {
  const [params, setParams] = useSearchParams();
  // Links from a project or site page: ?project= / ?location= / ?posting=.
  const postingId = routePosting ?? params.get("posting") ?? undefined;
  const projectId = postingId ? undefined : params.get("project") ?? undefined;
  const locationId = postingId ? undefined : params.get("location") ?? undefined;
  const scope: PhoneScope = { postingId, projectId, locationId };
  // Sort & filter: remembered per user on this device, applied by the database across every page and to the chip totals.
  const sortFilter = useApplicantSortFilter(!!locationId);
  const setScope = (next: { project?: string; location?: string }) => setParams((p) => {
    const n = new URLSearchParams(p);
    for (const k of ["project", "location", "posting", "page"]) n.delete(k);
    if (next.project) n.set("project", next.project);
    if (next.location) n.set("location", next.location);
    return n;
  });
  const projects = useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "projects"], enabled: !routePosting, staleTime: 300000,
    queryFn: async () => { const r = await (supabase as any).from("projects").select("id,name").is("deleted_at", null).order("name").limit(300); if (r.error) throw r.error; return (r.data ?? []) as { id: string; name: string }[]; },
  });
  const sites = useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "sites", projectId ?? null, locationId ?? null], enabled: !routePosting && !!(projectId || locationId), staleTime: 60000,
    queryFn: async () => {
      let q = (supabase as any).from("project_locations").select("id,name,project_id").order("name");
      q = projectId ? q.eq("project_id", projectId) : q.eq("id", locationId);
      const r = await q; if (r.error) throw r.error; return (r.data ?? []) as { id: string; name: string; project_id: string }[];
    },
  });
  const tab: AppTab = APP_TABS.find((t) => t.value === params.get("tab"))?.value ?? "new";
  const urlTerm = params.get("q") ?? "";
  const [term, setTerm] = useState(urlTerm);
  const [openId, setOpenId] = useState<string | null>(null);
  const [assignFor, setAssignFor] = useState<{ id: string; name: string } | null>(null);
  const [size, setSize] = useState(() => readPageSize(PHONE_SIZE_KEY, PHONE_DEFAULT_SIZE));
  const urlPage = Math.max(1, Number(params.get("page")) || 1);
  const { isAdmin, isManager } = useUserRole();
  const canDecide = isAdmin || isManager;
  const queryClient = useQueryClient();

  // Typing waits 350 ms before it reaches the URL (and the server).
  useEffect(() => {
    const next = term.trim();
    if (next === urlTerm) return;
    const timer = setTimeout(() => setParams((p) => { const n = new URLSearchParams(p); if (next) n.set("q", next); else n.delete("q"); n.delete("page"); return n; }, { replace: true }), 350);
    return () => clearTimeout(timer);
  }, [term, urlTerm, setParams]);

  const counts = usePhoneApplicationCounts(urlTerm, scope, sortFilter.options);
  const total = counts.data?.[tab];
  // A page past the end (the tab shrank after a decision) falls back to the last page once the total is known.
  const page = total === undefined ? urlPage : pageWindow(urlPage, size, total).page;
  const list = usePhoneApplicationPage(tab, urlTerm, scope, page, size, sortFilter.options);
  // A changed sort or filter starts again at page 1.
  const optionsKey = JSON.stringify(sortFilter.options);
  const lastOptions = useRef(optionsKey);
  useEffect(() => {
    if (lastOptions.current === optionsKey) return;
    lastOptions.current = optionsKey;
    setParams((p) => { if (!p.has("page")) return p; const n = new URLSearchParams(p); n.delete("page"); return n; }, { replace: true });
  }, [optionsKey, setParams]);
  const detail = usePhoneApplicationDetail(openId);
  const posting = useQuery({
    queryKey: [PHONE_APPLICATIONS_KEY, "posting", postingId], enabled: !!postingId,
    queryFn: async () => { const r = await (supabase as any).from("job_postings").select("id,project_task_orders(title,project_id,projects:project_id(name))").eq("id", postingId).maybeSingle(); if (r.error) throw r.error; return r.data as { project_task_orders: { title: string | null; project_id: string | null; projects: { name: string | null } | null } | null } | null; },
  });

  // Any saved decision (approve, reject, ask for info, notes…) refreshes the cards, the counts and the open application.
  const mutating = useIsMutating();
  const wasMutating = useRef(false);
  useEffect(() => {
    if (mutating) { wasMutating.current = true; return; }
    if (wasMutating.current) { wasMutating.current = false; void queryClient.invalidateQueries({ queryKey: [PHONE_APPLICATIONS_KEY] }); }
  }, [mutating, queryClient]);

  const hasCards = !!list.data?.length;
  useEffect(() => { if (hasCards) void loadDetail(); }, [hasCards]);

  // Changing the tab, the search or the page size starts again at page 1.
  const setTab = (value: AppTab) => setParams((p) => { const n = new URLSearchParams(p); n.set("tab", value); n.delete("page"); return n; });
  const top = useRef<HTMLDivElement | null>(null);
  const setPage = (next: number) => { setParams((p) => { const n = new URLSearchParams(p); if (next > 1) n.set("page", String(next)); else n.delete("page"); return n; }); top.current?.scrollIntoView({ block: "start" }); };
  const changeSize = (next: number) => { savePageSize(PHONE_SIZE_KEY, next); setSize(next); setPage(1); };
  const cards = list.data ?? [];
  // One request for the whole page's photos and one for its site assignments; nothing is asked per card.
  const cardIds = cards.map((c) => c.id);
  const photos = useApplicantThumbs(cardIds);
  const extras = useApplicationCardExtras(cardIds);
  const order = posting.data?.project_task_orders;

  return (
    <div ref={top} aria-label="Applicants" className="px-4 pt-3 pb-28 space-y-3 scroll-mt-16">
      <header className="space-y-1">
        {postingId && <Link to={order?.project_id ? `/projects/${order.project_id}` : "/staffing/applications"} className="inline-flex min-h-11 items-center gap-1 text-sm text-primary"><ArrowLeft className="h-4 w-4" />{order?.projects?.name || "All applicants"}</Link>}
        <h1 className="text-lg font-semibold leading-tight">{postingId ? order?.title || "Posting" : "Applicants"}</h1>
        {postingId && <Link to="/staffing/applications" className="inline-flex min-h-11 items-center text-xs text-muted-foreground underline">See applicants for every posting</Link>}
      </header>

      {!routePosting && !postingId && (
        <div className="grid grid-cols-2 gap-2" data-testid="applicant-scope">
          <Select value={projectId ?? sites.data?.find((s) => s.id === locationId)?.project_id ?? "all"} onValueChange={(v) => setScope(v === "all" ? {} : { project: v })}>
            <SelectTrigger aria-label="Project filter" className="h-11 min-w-0"><SelectValue placeholder="All projects" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All projects</SelectItem>{(projects.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={locationId ?? "all"} disabled={!sites.data?.length} onValueChange={(v) => setScope({ project: projectId ?? sites.data?.find((s) => s.id === locationId)?.project_id, location: v === "all" ? undefined : v })}>
            <SelectTrigger aria-label="Location filter" className="h-11 min-w-0"><SelectValue placeholder="All sites" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All sites</SelectItem>{(sites.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}

      {!postingId && <PostingFinder canEdit={isAdmin || isManager} alsoTerm={term} />}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label="Search applicants" placeholder="Name, email or phone" className="h-11 pl-9" value={term} onChange={(e) => setTerm(e.target.value)} />
      </div>

      <SortFilterChips chips={sortFilter.chips} prefs={sortFilter.prefs} onChange={sortFilter.update} onReset={sortFilter.reset} />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <SortFilterControl prefs={sortFilter.prefs} onChange={sortFilter.update} onReset={sortFilter.reset} count={sortFilter.chips.length} states={counts.data?.states ?? []} siteSelected={!!locationId} />
        <div role="tablist" aria-label="Application status" className="flex gap-2">
          {APP_TABS.map((t) => (
            <button key={t.value} role="tab" type="button" aria-selected={tab === t.value} onClick={() => setTab(t.value)}
              className={cn("min-h-11 shrink-0 rounded-full border px-3 text-sm", tab === t.value ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground")}>
              {t.label}<span className="ml-1.5 tabular-nums opacity-80">{counts.data ? counts.data[t.value] : "…"}</span>
            </button>
          ))}
        </div>
      </div>

      {list.isLoading ? [0, 1, 2, 3, 4].map((k) => <Skeleton key={k} className="h-[76px] w-full rounded-xl" />)
        : list.error ? <p role="alert" className="text-sm text-destructive">Applicants could not load. <Button variant="link" className="h-auto p-0" onClick={() => void list.refetch()}>Retry</Button></p>
        : cards.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{sortFilter.chips.length ? "No one matches these filters in this tab." : urlTerm ? "No one matches that search in this tab." : "No one here right now."}</p>
        : <ul className="space-y-2">{cards.map((a) => {
            const name = [a.applicants?.first_name, a.applicants?.last_name].filter(Boolean).join(" ") || "Applicant";
            const order = a.job_postings?.project_task_orders;
            const place = [a.applicants?.city, a.applicants?.state].filter(Boolean).join(", ");
            const opening = openId === a.id && !detail.data && !detail.error;
            const chips = siteChips(extras.data?.[a.id]?.sites);
            return (
              <li key={a.id} className="phone-card flex items-stretch border" data-testid="applicant-card">
                <button type="button" aria-label={`Open ${name}`} onClick={() => setOpenId(a.id)} className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left active:opacity-80">
                  <ApplicantAvatar name={name} url={photos.data?.[a.id]} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="min-w-0 truncate text-sm font-semibold">{name}</span>{a.contacted_at && <Badge variant="outline" className="shrink-0 text-[10px] font-normal">Contacted</Badge>}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[order?.title, order?.projects?.name].filter(Boolean).join(" · ") || "No posting"}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{[place, a.miles != null ? `${a.miles} mi from site` : "", ago(a)].filter(Boolean).join(" · ")}</span>
                    {chips.shown.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1" data-testid="site-chips">
                        {chips.shown.map((c) => <span key={c.key} className={cn("inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]", c.pending ? "border-amber-400/60 text-amber-700 dark:text-amber-300" : "border-primary/40 text-foreground")}><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{c.label}</span></span>)}
                        {chips.more > 0 && <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">+{chips.more} more</span>}
                      </span>
                    )}
                  </span>
                  {opening ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" /> : !canDecide ? <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" /> : null}
                </button>
                {canDecide && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" aria-label={`Actions for ${name}`} className="flex w-11 shrink-0 items-center justify-center rounded-r-[20px] text-muted-foreground active:opacity-70"><MoreVertical className="h-5 w-5" /></button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem className="h-11" onSelect={() => setOpenId(a.id)}>Open application</DropdownMenuItem>
                      <DropdownMenuItem className="h-11" onSelect={() => setAssignFor({ id: a.id, name })}><MapPin className="mr-2 h-4 w-4" />Assign to site</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            );
          })}</ul>}

      {(total ?? 0) > 0 && <PageSizeBar page={page} size={size} total={total ?? 0} onPage={setPage} onSize={changeSize} busy={list.isFetching && list.isPlaceholderData} />}
      {detail.error && openId && <p role="alert" className="text-sm text-destructive">That application could not open. <Button variant="link" className="h-auto p-0" onClick={() => void detail.refetch()}>Retry</Button></p>}

      {openId && detail.data && <Suspense fallback={null}><ApplicationDetailDialog open onOpenChange={(v) => { if (!v) setOpenId(null); }} application={detail.data} /></Suspense>}
      {assignFor && canDecide && <Suspense fallback={null}><AssignToSiteDialog open applicationId={assignFor.id} name={assignFor.name} onOpenChange={(v) => { if (!v) setAssignFor(null); }} /></Suspense>}
    </div>
  );
}
