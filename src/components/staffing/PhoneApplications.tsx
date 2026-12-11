import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowLeft, ChevronRight, Loader2, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_TABS, type AppTab } from "@/lib/applicationTabs";
import { PHONE_APPLICATIONS_KEY, usePhoneApplicationCounts, usePhoneApplicationDetail, usePhoneApplicationList, type PhoneApplicationCard } from "@/hooks/usePhoneApplications";
import { cn } from "@/lib/utils";

// The full application screen is heavy: its code loads after the first cards are on screen.
const loadDetail = () => import("@/components/staffing/ApplicationDetailDialog");
const ApplicationDetailDialog = lazy(() => loadDetail().then((m) => ({ default: m.ApplicationDetailDialog })));

const ago = (a: PhoneApplicationCard) => { const at = a.submitted_at || a.created_at; return at ? `${formatDistanceToNowStrict(new Date(at))} ago` : ""; };

/** Phone applicants list: 30 light cards at a time, counts and search on the server, full application only when a card is opened. */
export function PhoneApplications({ postingId }: { postingId?: string }) {
  const [params, setParams] = useSearchParams();
  const tab: AppTab = APP_TABS.find((t) => t.value === params.get("tab"))?.value ?? "new";
  const urlTerm = params.get("q") ?? "";
  const [term, setTerm] = useState(urlTerm);
  const [openId, setOpenId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // Typing waits 350 ms before it reaches the URL (and the server).
  useEffect(() => {
    const next = term.trim();
    if (next === urlTerm) return;
    const timer = setTimeout(() => setParams((p) => { const n = new URLSearchParams(p); if (next) n.set("q", next); else n.delete("q"); return n; }, { replace: true }), 350);
    return () => clearTimeout(timer);
  }, [term, urlTerm, setParams]);

  const list = usePhoneApplicationList(tab, urlTerm, postingId);
  const counts = usePhoneApplicationCounts(urlTerm, postingId);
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

  // Next 30 load when the "Show more" button scrolls into view; tapping it works too.
  const more = useRef<HTMLButtonElement | null>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const el = more.current;
    if (!el || !hasNextPage || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const hasCards = !!list.data?.pages[0]?.length;
  useEffect(() => { if (hasCards) void loadDetail(); }, [hasCards]);

  const setTab = (value: AppTab) => setParams((p) => { const n = new URLSearchParams(p); n.set("tab", value); return n; });
  const cards = list.data?.pages.flat() ?? [];
  const order = posting.data?.project_task_orders;

  return (
    <div aria-label="Applicants" className="px-4 pt-3 pb-28 space-y-3">
      <header className="space-y-1">
        {postingId && <Link to={order?.project_id ? `/projects/${order.project_id}` : "/staffing/applications"} className="inline-flex min-h-11 items-center gap-1 text-sm text-primary"><ArrowLeft className="h-4 w-4" />{order?.projects?.name || "All applicants"}</Link>}
        <h1 className="text-lg font-semibold leading-tight">{postingId ? order?.title || "Posting" : "Applicants"}</h1>
        {postingId && <Link to="/staffing/applications" className="text-xs text-muted-foreground underline">See applicants for every posting</Link>}
      </header>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label="Search applicants" placeholder="Name, email or phone" className="h-11 pl-9" value={term} onChange={(e) => setTerm(e.target.value)} />
      </div>

      <div role="tablist" aria-label="Application status" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {APP_TABS.map((t) => (
          <button key={t.value} role="tab" type="button" aria-selected={tab === t.value} onClick={() => setTab(t.value)}
            className={cn("min-h-11 shrink-0 rounded-full border px-3 text-sm", tab === t.value ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground")}>
            {t.label}<span className="ml-1.5 tabular-nums opacity-80">{counts.data ? counts.data[t.value] : "…"}</span>
          </button>
        ))}
      </div>

      {list.isLoading ? [0, 1, 2, 3, 4].map((k) => <Skeleton key={k} className="h-[76px] w-full rounded-xl" />)
        : list.error ? <p role="alert" className="text-sm text-destructive">Applicants could not load. <Button variant="link" className="h-auto p-0" onClick={() => void list.refetch()}>Retry</Button></p>
        : cards.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{urlTerm ? "No one matches that search in this tab." : "No one here right now."}</p>
        : <ul className="space-y-2">{cards.map((a) => {
            const name = [a.applicants?.first_name, a.applicants?.last_name].filter(Boolean).join(" ") || "Applicant";
            const order = a.job_postings?.project_task_orders;
            const place = [a.applicants?.city, a.applicants?.state].filter(Boolean).join(", ");
            const opening = openId === a.id && !detail.data && !detail.error;
            return (
              <li key={a.id}>
                <button type="button" aria-label={`Open ${name}`} onClick={() => setOpenId(a.id)} className="phone-card flex w-full items-center gap-3 border p-3 text-left active:opacity-80">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="min-w-0 truncate text-sm font-semibold">{name}</span>{a.contacted_at && <Badge variant="outline" className="shrink-0 text-[10px] font-normal">Contacted</Badge>}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[order?.title, order?.projects?.name].filter(Boolean).join(" · ") || "No posting"}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{[place, ago(a)].filter(Boolean).join(" · ")}</span>
                  </span>
                  {opening ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
                </button>
              </li>
            );
          })}</ul>}

      {hasNextPage && <Button ref={more} variant="outline" className="h-12 w-full" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>{isFetchingNextPage ? "Loading…" : "Show more"}</Button>}
      {detail.error && openId && <p role="alert" className="text-sm text-destructive">That application could not open. <Button variant="link" className="h-auto p-0" onClick={() => void detail.refetch()}>Retry</Button></p>}

      {openId && detail.data && <Suspense fallback={null}><ApplicationDetailDialog open onOpenChange={(v) => { if (!v) setOpenId(null); }} application={detail.data} /></Suspense>}
    </div>
  );
}
