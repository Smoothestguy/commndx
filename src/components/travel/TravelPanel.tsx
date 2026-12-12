import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Car, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUserRole } from "@/hooks/useUserRole";
import { FLAG_LABEL, hoursLabel, type TripFlag } from "@/lib/travelPay";
import { clockLabel } from "../../../supabase/functions/_shared/arrival";

// Site roster / time: travel time from opt-in commute tracking, as its own "Travel" lines apart from worked hours.
// Each trip starts Pending; an admin or manager approves, adjusts the minutes or rejects it. Hours are visible to
// office staff; dollars only to admins and managers. Nothing here changes punches or time entries.
type Trip = { id: string; personnel_id: string; work_date: string; direction: "to_work" | "from_work"; departed_at: string; ended_at: string | null; estimate_minutes: number | null; minutes: number | null; auto_closed: boolean;
  flags: TripFlag[]; status: "open" | "pending" | "approved" | "rejected"; approved_minutes: number | null; payable_minutes: number | null; review_note: string | null; vendor_bill_id: string | null; payment_id: string | null;
  personnel: { first_name: string | null; last_name: string | null } | null };
const ERR: Record<string, string> = { rule_off: "Travel time is not turned on for this site (Settings → Travel time).", minutes_required: "This trip has no end. Type the minutes to approve.", no_rate: "No rate is set for this person or for travel.", exported: "Already on a bill or payment.", still_open: "This trip is still in progress." };
const badge: Record<Trip["status"], string> = { open: "text-muted-foreground", pending: "border-warning/60 text-warning font-medium", approved: "border-success/40 text-success", rejected: "border-destructive/50 text-destructive" };

export function TravelPanel({ locationId, timezone, collapsed }: { locationId: string; timezone?: string | null; collapsed?: boolean }) {
  const { isAdmin, isManager } = useUserRole();
  const canDecide = isAdmin || isManager;
  const zone = timezone || "America/Chicago";
  const qc = useQueryClient();
  const [open, setOpen] = useState(!collapsed);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const key = ["travel-trips", locationId];
  const q = useQuery({ queryKey: key, refetchInterval: 120_000, queryFn: async () => {
    const since = new Date(Date.now() - 21 * 86400_000).toISOString().slice(0, 10);
    const { data, error } = await (supabase as any).from("travel_trips")
      .select("id,personnel_id,work_date,direction,departed_at,ended_at,estimate_minutes,minutes,auto_closed,flags,status,approved_minutes,payable_minutes,review_note,vendor_bill_id,payment_id,personnel:personnel_id(first_name,last_name)")
      .eq("location_id", locationId).eq("for_review", true).or(`work_date.gte.${since},status.eq.pending`).order("work_date", { ascending: false }).order("departed_at", { ascending: false }).limit(300);
    if (error) throw error;
    return (data ?? []) as Trip[];
  } });
  const ids = (q.data ?? []).filter((t) => t.status === "approved").map((t) => t.id);
  const pay = useQuery({ queryKey: ["travel-trip-pay", locationId, ids.join(",")], enabled: canDecide && ids.length > 0, queryFn: async () => {
    const { data, error } = await (supabase as any).from("travel_trip_pay").select("trip_id,rate,amount").in("trip_id", ids);
    if (error) throw error;
    return Object.fromEntries(((data ?? []) as { trip_id: string; rate: number; amount: number }[]).map((p) => [p.trip_id, p]));
  } });
  const review = useMutation({
    mutationFn: async (o: { trip: Trip; decision: "approve" | "reject" }) => {
      const typed = edit[o.trip.id];
      const minutes = o.decision === "approve" && typed !== undefined && typed !== "" ? Number(typed) : undefined;
      if (minutes !== undefined && !(Number.isInteger(minutes) && minutes >= 1 && minutes <= 600)) throw new Error("Minutes must be a whole number from 1 to 600.");
      const { data, error } = await supabase.functions.invoke("travel-pay", { body: { action: "review", trip_id: o.trip.id, decision: o.decision, ...(minutes !== undefined ? { minutes } : {}) } });
      if (error) { let code = ""; try { code = (await (error as any).context?.json?.())?.error ?? ""; } catch { /* keep default */ } throw new Error(ERR[code] ?? "Could not save the decision."); }
      return data;
    },
    onSuccess: (_d, o) => { toast.success(o.decision === "approve" ? "Travel approved" : "Travel rejected"); setEdit((e) => { const n = { ...e }; delete n[o.trip.id]; return n; }); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ["travel-trip-pay", locationId] }); },
    onError: (e: any) => toast.error(e?.message ?? "Could not save the decision."),
  });
  const list = q.data ?? [];
  if (!list.length) return null;
  const pending = list.filter((t) => t.status === "pending").length;
  const name = (t: Trip) => [t.personnel?.first_name, t.personnel?.last_name].filter(Boolean).join(" ") || "Unnamed";
  const day = (d: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  return <section aria-label="Travel time" className="mb-4 rounded-lg border" data-testid="travel-panel">
    <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left">
      <Car className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">Travel time</span><span className="block text-xs text-muted-foreground">{pending} pending · separate from worked hours · counts only after approval</span></span>
      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
    {open && <ul className="divide-y border-t">{list.map((t) => {
      const exported = !!(t.vendor_bill_id || t.payment_id);
      const p = pay.data?.[t.id];
      return <li key={t.id} className="space-y-1.5 px-3 py-2 text-sm" data-testid="travel-row">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 break-words font-medium">{name(t)}</span>
          <Badge variant="outline" className={`font-normal capitalize ${badge[t.status]}`} data-testid="travel-status">{t.status === "open" ? "In progress" : t.status}</Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Travel · {day(t.work_date)} · {t.direction === "to_work" ? "to work" : "going home"} · left {clockLabel(t.departed_at, zone)}{t.ended_at ? ` · arrived ${clockLabel(t.ended_at, zone)}` : t.status === "open" ? "" : " · no end"}
          {" · "}logged {hoursLabel(t.minutes)}{t.estimate_minutes != null ? ` (estimate ${hoursLabel(t.estimate_minutes)})` : ""}
        </p>
        {t.flags.length > 0 && <div className="flex flex-wrap gap-1" data-testid="travel-flags">{t.flags.map((f) => <Badge key={f} variant="outline" className="border-warning/60 font-normal text-warning">{FLAG_LABEL[f] ?? f}</Badge>)}</div>}
        {t.status === "approved" && <p className="text-xs" data-testid="travel-approved">Approved {hoursLabel(t.approved_minutes)} · payable {hoursLabel(t.payable_minutes)}{p ? ` · $${Number(p.amount).toFixed(2)} at $${Number(p.rate).toFixed(2)}/h` : ""}{exported ? ` · on a ${t.vendor_bill_id ? "bill" : "payment"}` : ""}</p>}
        {canDecide && t.status !== "open" && !exported && <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Minutes<Input aria-label={`Minutes for ${name(t)}`} inputMode="numeric" className="h-9 w-20" placeholder={t.minutes != null ? String(t.minutes) : ""} value={edit[t.id] ?? (t.approved_minutes != null ? String(t.approved_minutes) : "")} onChange={(e) => setEdit((x) => ({ ...x, [t.id]: e.target.value }))} /></label>
          <Button size="sm" className="h-9" disabled={review.isPending} onClick={() => review.mutate({ trip: t, decision: "approve" })}>{t.status === "approved" ? "Update" : "Approve"}</Button>
          {t.status !== "rejected" && <Button size="sm" variant="outline" className="h-9" disabled={review.isPending} onClick={() => review.mutate({ trip: t, decision: "reject" })}>Reject</Button>}
        </div>}
      </li>;
    })}</ul>}
  </section>;
}
