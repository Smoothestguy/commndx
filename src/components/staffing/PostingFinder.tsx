import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Briefcase, Pencil, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { postingMatches, postingPlace } from "@/lib/postingSearch";
import type { TaskOrder } from "@/integrations/supabase/hooks/useStaffingApplications";

// The posting editor is heavy; its code loads only when someone presses Edit.
const TaskOrderWizard = lazy(() => import("@/components/staffing/TaskOrderWizard").then((m) => ({ default: m.TaskOrderWizard })));

/** Opens the normal posting editor for one staffing request, loading the request first. */
export function EditPostingButton({ taskOrderId, title, className }: { taskOrderId: string; title: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const order = useQuery({
    queryKey: ["task-order-for-edit", taskOrderId], enabled: open,
    queryFn: async () => { const r = await supabase.from("project_task_orders").select("*").eq("id", taskOrderId).maybeSingle(); if (r.error) throw r.error; return r.data as unknown as TaskOrder | null; },
  });
  return (
    <>
      <Button type="button" variant="outline" className={className ?? "h-11 shrink-0"} aria-label={`Edit posting ${title}`} onClick={() => setOpen(true)}><Pencil className="mr-1.5 h-4 w-4" />Edit posting</Button>
      {open && order.isError && <p role="alert" className="basis-full text-sm text-destructive">This posting could not be opened. Try again.</p>}
      {open && order.data && <Suspense fallback={null}><TaskOrderWizard open mode="edit" taskOrder={order.data} onOpenChange={(v) => { if (!v) setOpen(false); }} /></Suspense>}
    </>
  );
}

type Found = { id: string; is_open: boolean; project_task_orders: { id: string; title: string | null } | null };

/** Find a posting by title, project, site name, site number or position. `alsoTerm` is what was typed in the people search, so a posting typed there is still offered. */
export function PostingFinder({ canEdit, alsoTerm = "" }: { canEdit: boolean; alsoTerm?: string }) {
  const [term, setTerm] = useState("");
  const all = useQuery({
    queryKey: ["posting-finder"], staleTime: 60000,
    queryFn: async () => {
      const r = await (supabase as any).from("job_postings")
        .select("id,is_open,project_task_orders(id,title,location_address,projects:project_id(name),project_locations:location_id(name,project_number,city,address),task_order_positions(position_label))")
        .order("is_open", { ascending: false }).order("created_at", { ascending: false });
      if (r.error) throw r.error;
      return (r.data ?? []) as Found[];
    },
  });
  const own = term.trim(), other = alsoTerm.trim();
  const active = own || (other.length >= 3 ? other : "");
  const hits = active ? (all.data ?? []).filter((p) => postingMatches(p, active)) : [];
  if (!own && !hits.length) return (
    <div className="relative" data-testid="posting-finder">
      <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" aria-label="Find a posting" placeholder="Find a posting: title, site or site number" className="h-11 pl-9" value={term} onChange={(e) => setTerm(e.target.value)} />
    </div>
  );
  return (
    <div className="space-y-2" data-testid="posting-finder">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label="Find a posting" placeholder="Find a posting: title, site or site number" className="h-11 pl-9" value={term} onChange={(e) => setTerm(e.target.value)} />
      </div>
      {all.isError ? <p role="alert" className="text-sm text-destructive">Postings could not load. <Button variant="link" className="h-auto p-0" onClick={() => void all.refetch()}>Retry</Button></p>
        : all.isLoading ? <p className="text-sm text-muted-foreground">Looking…</p>
        : !hits.length ? <p className="text-sm text-muted-foreground">No posting matches “{active}”. Try part of the title, the site name or the site number.</p>
        : <ul className="divide-y rounded-md border bg-card" aria-label={`Postings matching ${active}`}>
          {hits.map((p) => {
            const title = p.project_task_orders?.title || "Untitled posting";
            return (
              <li key={p.id} className="space-y-2 px-3 py-2" data-testid="posting-hit">
                <div className="min-w-0">
                  <p className="line-clamp-2 break-words text-sm font-medium">{title}{!p.is_open && <Badge variant="outline" className="ml-2 align-middle">Closed</Badge>}</p>
                  <p className="break-words text-xs text-muted-foreground">{postingPlace(p)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" className="h-11 shrink-0"><Link to={`/staffing/applications/posting/${p.id}`}>Applicants</Link></Button>
                  {canEdit && p.project_task_orders && <EditPostingButton taskOrderId={p.project_task_orders.id} title={title} />}
                </div>
              </li>
            );
          })}
        </ul>}
    </div>
  );
}
