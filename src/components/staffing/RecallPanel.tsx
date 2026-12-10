import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Loader2, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AvailabilityBadge } from "@/components/workforce/AvailabilityBadge";
import { RatingStars } from "@/components/workforce/RatingDialog";
import { formatLocalDate } from "@/lib/dateUtils";
import { renderMergeTags } from "@/lib/mergeTags";
import { DEFAULT_RECALL_TEXT, defaultRecallSelection, openHeadcount, type RecallCandidate } from "@/lib/recall";

interface Props {
  taskOrderId: string;
  /** Approved hires per position label (lower-cased); used for the open headcount. */
  hiredByPosition?: Map<string, number>;
  defaultOpen?: boolean;
}

const SHOWN = 10;
const BATCH = 25;
const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

/** Rehire first: ranked past workers per position (bench, rating, distance, availability). Texts go out only on an explicit click. */
export function RecallPanel({ taskOrderId, hiredByPosition, defaultOpen = false }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(defaultOpen);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [textOpen, setTextOpen] = useState(false);
  const [message, setMessage] = useState(DEFAULT_RECALL_TEXT);
  const [sending, setSending] = useState(false);

  const ctx = useQuery({
    queryKey: ["recall-context", taskOrderId],
    enabled: open,
    queryFn: async () => {
      const [to, pos, posting] = await Promise.all([
        supabase.from("project_task_orders")
          .select("id, title, location_address, start_at, approx_duration, per_diem_amount, projects:project_id ( name, address, city, state, zip, start_date, end_date )")
          .eq("id", taskOrderId).maybeSingle(),
        supabase.from("task_order_positions").select("id, position_label, headcount, advertised_pay_rate, show_pay_publicly").eq("task_order_id", taskOrderId).order("created_at"),
        supabase.from("job_postings").select("id, is_open, public_token").eq("task_order_id", taskOrderId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (to.error) throw to.error;
      if (pos.error) throw pos.error;
      return { taskOrder: to.data as any, positions: pos.data ?? [], posting: posting.data ?? null };
    },
  });
  const list = useQuery({
    queryKey: ["recall-candidates", taskOrderId],
    enabled: open,
    queryFn: async (): Promise<RecallCandidate[]> => {
      const { data, error } = await supabase.rpc("recall_candidates", { p_task_order_id: taskOrderId });
      if (error) throw error;
      return (data ?? []) as RecallCandidate[];
    },
  });

  const groups = useMemo(() => {
    const rows = list.data ?? [];
    return (ctx.data?.positions ?? []).map((p) => {
      const candidates = rows.filter((r) => r.position_id === p.id).sort((a, b) => a.rank - b.rank);
      return { position: p, candidates, open: openHeadcount(p.headcount, hiredByPosition?.get(norm(p.position_label)) ?? 0) };
    });
  }, [list.data, ctx.data, hiredByPosition]);

  // Default selection: top N per position, N = open headcount. Set once per load; staff changes are kept.
  useEffect(() => {
    if (selected !== null || !list.data || !ctx.data) return;
    setSelected(new Set(groups.flatMap((g) => defaultRecallSelection(g.candidates, g.open))));
  }, [list.data, ctx.data, groups, selected]);

  const people = useMemo(() => {
    const m = new Map<string, RecallCandidate>();
    for (const r of list.data ?? []) if (!m.has(r.personnel_id)) m.set(r.personnel_id, r);
    return m;
  }, [list.data]);
  const chosen = [...(selected ?? [])].filter((id) => people.get(id)?.can_text);
  const posting = ctx.data?.posting;
  const blocked = !posting ? "Create the posting first to text an apply link." : !posting.is_open ? "Posting is closed. Reopen it to text past workers." : null;

  const resolved = useMemo(
    () => renderMergeTags(message, { project: ctx.data?.taskOrder?.projects ?? null, taskOrder: ctx.data?.taskOrder ?? null, positions: ctx.data?.positions ?? [] }),
    [message, ctx.data],
  );
  const firstName = (people.get(chosen[0] ?? "")?.full_name ?? "there").split(" ")[0];
  const fill = (text: string, tag: string, value: string) => text.split(tag).join(value);
  const preview = fill(fill(fill(resolved, "{first_name}", firstName), "{name}", people.get(chosen[0] ?? "")?.full_name ?? ""), "{link}", "[their personal apply link]");

  const toggle = (id: string) => setSelected((prev) => {
    const next = new Set(prev ?? []);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const send = async () => {
    if (!chosen.length || !resolved.trim()) return;
    setSending(true);
    const total = { sent: 0, failed: 0, skipped: 0 };
    try {
      for (let i = 0; i < chosen.length; i += BATCH) {
        const batch = chosen.slice(i, i + BATCH);
        const { data, error } = await supabase.functions.invoke("invite-past-workers-sms", {
          body: { mode: "recall", task_order_id: taskOrderId, personnel_ids: batch, message: resolved },
        });
        if (error || data?.error) {
          total.failed += batch.length;
          toast.error(typeof data?.error === "string" ? data.error : error?.message ?? "Text failed");
        } else {
          total.sent += data.sent ?? 0; total.failed += data.failed ?? 0; total.skipped += data.skipped ?? 0;
        }
      }
      if (total.sent) toast.success(`Recall text: ${total.sent} sent${total.failed ? `, ${total.failed} failed` : ""}${total.skipped ? `, ${total.skipped} skipped` : ""}`);
      setTextOpen(false);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["recall-candidates", taskOrderId] });
      qc.invalidateQueries({ queryKey: ["invite-funnel"] });
    } finally {
      setSending(false);
    }
  };

  const loading = ctx.isLoading || list.isLoading;
  const total = people.size;

  return (
    <div className="rounded-md border">
      <button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-medium">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <Users className="h-4 w-4 text-primary" /> Recall past workers
          {open && !loading && <Badge variant="secondary" className="text-xs">{total}</Badge>}
        </span>
        <span className="text-xs text-muted-foreground">Rehire first</span>
      </button>

      {open && (
        <div className="space-y-3 border-t p-3">
          {loading ? (
            <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : list.isError || ctx.isError ? (
            <p className="text-sm text-destructive">{((list.error ?? ctx.error) as Error).message}</p>
          ) : groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add positions to see matching past workers.</p>
          ) : (
            <>
              {groups.map((g) => {
                const showAll = expanded.has(g.position.id);
                const rows = showAll ? g.candidates : g.candidates.slice(0, SHOWN);
                return (
                  <div key={g.position.id}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{g.position.position_label}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{g.open} open · {g.candidates.length} match{g.candidates.length === 1 ? "" : "es"}</span>
                    </div>
                    {g.candidates.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No past workers match this position yet.</p>
                    ) : (
                      <ul className="divide-y rounded-md border">
                        {rows.map((c) => {
                          const id = `recall-${g.position.id}-${c.personnel_id}`;
                          return (
                            <li key={c.personnel_id} className="flex items-start gap-3 px-3 py-2">
                              <Checkbox id={id} className="mt-1" checked={!!selected?.has(c.personnel_id) && c.can_text} disabled={!c.can_text} onCheckedChange={() => toggle(c.personnel_id)} />
                              <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                  <span className="font-medium">{c.full_name}</span>
                                  {c.on_bench && <Badge className="text-[10px]">Bench</Badge>}
                                  <RatingStars value={c.rating != null ? Number(c.rating) : null} />
                                  <AvailabilityBadge value={c} />
                                  {c.already_applied && <Badge variant="outline" className="text-[10px]">Applied</Badge>}
                                  {!c.already_applied && c.invited_at && <Badge variant="outline" className="text-[10px]">Texted {formatLocalDate(c.invited_at, "MMM d")}</Badge>}
                                </div>
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  {c.miles != null ? `${Math.round(Number(c.miles))} mi` : "Distance unknown"}
                                  {" · "}
                                  {c.last_project_name ? `Last: ${c.last_project_name}${c.last_worked_on ? ` (${formatLocalDate(c.last_worked_on, "MMM yyyy")})` : ""}` : "No project yet"}
                                  {" · "}
                                  {c.match_reason}
                                  {!c.can_text && <span className="text-destructive"> · {c.cant_text_reason}</span>}
                                </div>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {g.candidates.length > SHOWN && (
                      <Button variant="ghost" size="sm" className="mt-1 h-7 text-xs" onClick={() => setExpanded((prev) => { const n = new Set(prev); if (n.has(g.position.id)) n.delete(g.position.id); else n.add(g.position.id); return n; })}>
                        {showAll ? "Show fewer" : `Show all ${g.candidates.length}`}
                      </Button>
                    )}
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">{blocked ?? "Each person gets their own apply link."}</span>
                <Button size="sm" disabled={!chosen.length || !!blocked} onClick={() => setTextOpen(true)}>
                  <Send className="mr-1 h-4 w-4" /> Text selected ({chosen.length})
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      <Dialog open={textOpen} onOpenChange={(o) => { if (!sending) setTextOpen(o); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Text {chosen.length} past worker{chosen.length === 1 ? "" : "s"}</DialogTitle>
            <DialogDescription>Sent only when you press Send. People who opted out or gave no text consent are never texted.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="recall-message">Message</Label>
              <Textarea id="recall-message" rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} disabled={sending} />
              <p className="text-xs text-muted-foreground">Tags: {"{first_name}"} {"{link}"} {"{{project_name}}"} {"{{location}}"} {"{{start_date}}"} {"{{pay_rate}}"}</p>
            </div>
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Preview</div>
              {preview}
            </div>
            {!resolved.includes("{link}") && <p className="text-xs text-warning">Add {"{link}"} so they can apply.</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTextOpen(false)} disabled={sending}>Cancel</Button>
            <Button onClick={send} disabled={sending || !chosen.length || !resolved.trim()}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Send to {chosen.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
