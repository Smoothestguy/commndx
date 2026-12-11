import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { safePath } from "@/lib/assistant";

// Settings → AI assistant (admins only): who can use it, the monthly spend cap, daily message limits, usage so far,
// what the watcher flagged and the log of every lookup the assistant made.
type Row = { staff_enabled: boolean; worker_enabled: boolean; applicant_enabled: boolean; watch_enabled: boolean; inbox_summary_enabled: boolean; monthly_cap_credits: number; staff_daily_limit: number; worker_daily_limit: number; applicant_daily_limit: number };
type Usage = { month_credits: number; lookups_month: number; by_audience: Record<string, { answers: number; credits: number; today: number }> };
const COLS = "staff_enabled, worker_enabled, applicant_enabled, watch_enabled, inbox_summary_enabled, monthly_cap_credits, staff_daily_limit, worker_daily_limit, applicant_daily_limit";
const db = supabase as any;
const AUDIENCES = [
  { key: "staff", label: "Staff (admins and managers)", model: "anthropic/claude-sonnet-5-5", limit: "staff_daily_limit", per: "per person per day" },
  { key: "worker", label: "Workers (help in the portal)", model: "anthropic/claude-haiku-5-5", limit: "worker_daily_limit", per: "per worker per day" },
  { key: "applicant", label: "Applicants (apply page)", model: "anthropic/claude-haiku-5-5", limit: "applicant_daily_limit", per: "per device or network per day" },
] as const;
/** What is wrong before saving, or null. */
export function aiSettingsProblem(d: { monthly_cap_credits: string; staff_daily_limit: string; worker_daily_limit: string; applicant_daily_limit: string }): string | null {
  if (!(Number(d.monthly_cap_credits) >= 0) || d.monthly_cap_credits.trim() === "") return "Enter the monthly cap in credits (0 turns the assistant off).";
  for (const k of ["staff_daily_limit", "worker_daily_limit", "applicant_daily_limit"] as const) if (!Number.isInteger(Number(d[k])) || Number(d[k]) < 0 || d[k].trim() === "") return "Daily limits must be whole numbers, 0 or more.";
  return null;
}
const when = (v: string) => new Date(v).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function AiAssistantSettings() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["ai-settings"], queryFn: async () => { const { data, error } = await db.from("ai_assistant_settings").select(COLS).eq("id", 1).single(); if (error) throw error; return data as Row; } });
  const usage = useQuery({ queryKey: ["ai-usage"], queryFn: async () => { const { data, error } = await db.rpc("ai_usage_summary"); if (error) throw error; return data as Usage; } });
  const issues = useQuery({ queryKey: ["ai-watch-issues"], queryFn: async () => { const { data, error } = await db.from("ai_watch_issues").select("id, kind, summary, link, created_at").neq("kind", "digest").order("created_at", { ascending: false }).limit(40); if (error) throw error; return data as { id: string; kind: string; summary: string; link: string | null; created_at: string }[]; } });
  const calls = useQuery({ queryKey: ["ai-tool-calls"], queryFn: async () => { const { data, error } = await db.from("ai_tool_calls").select("id, audience, tool, args, ok, row_count, ms, created_at").order("created_at", { ascending: false }).limit(40); if (error) throw error; return data as { id: string; audience: string; tool: string; args: Record<string, unknown>; ok: boolean; row_count: number | null; ms: number | null; created_at: string }[]; } });
  const [draft, setDraft] = useState<Row | null>(null), [nums, setNums] = useState({ monthly_cap_credits: "", staff_daily_limit: "", worker_daily_limit: "", applicant_daily_limit: "" });
  useEffect(() => { if (settings.data) { setDraft(settings.data); setNums({ monthly_cap_credits: String(settings.data.monthly_cap_credits), staff_daily_limit: String(settings.data.staff_daily_limit), worker_daily_limit: String(settings.data.worker_daily_limit), applicant_daily_limit: String(settings.data.applicant_daily_limit) }); } }, [settings.data]);
  useEffect(() => { if (window.location.hash === "#ai-assistant" && settings.data) document.getElementById("ai-assistant")?.scrollIntoView({ block: "start" }); }, [settings.data]);
  const problem = aiSettingsProblem(nums);
  const save = useMutation({
    mutationFn: async () => {
      if (!draft || problem) throw new Error(problem ?? "Not loaded");
      const { error } = await db.from("ai_assistant_settings").update({ staff_enabled: draft.staff_enabled, worker_enabled: draft.worker_enabled, applicant_enabled: draft.applicant_enabled, watch_enabled: draft.watch_enabled,
        monthly_cap_credits: Number(nums.monthly_cap_credits), staff_daily_limit: Number(nums.staff_daily_limit), worker_daily_limit: Number(nums.worker_daily_limit), applicant_daily_limit: Number(nums.applicant_daily_limit), updated_at: new Date().toISOString() }).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("AI assistant settings saved"); void qc.invalidateQueries({ queryKey: ["ai-settings"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!draft) return null;
  const spent = Number(usage.data?.month_credits ?? 0), cap = Number(nums.monthly_cap_credits) || 0, over = cap > 0 && spent >= cap;
  return (
    <Card id="ai-assistant" data-testid="ai-settings">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg"><Bot className="h-5 w-5" />AI assistant</CardTitle>
        <CardDescription>Claude, through the built-in AI. It reads and explains, and the watcher posts notices to the staff bell. It never sends a message and never changes a record.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          {AUDIENCES.map((a) => { const u = usage.data?.by_audience?.[a.key]; const on = draft[`${a.key}_enabled` as keyof Row] as boolean; return (
            <div key={a.key} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_auto] sm:items-center" data-testid={`ai-audience-${a.key}`}>
              <label className="flex min-h-11 items-center gap-3">
                <Switch checked={on} onCheckedChange={(v) => setDraft({ ...draft, [`${a.key}_enabled`]: v })} aria-label={a.label} />
                <span className="min-w-0"><span className="block text-sm font-medium">{a.label}</span><span className="block break-all text-xs text-muted-foreground">{a.model} · {u ? `${u.answers} answers this month, ${u.today} today, ${Number(u.credits).toFixed(2)} credits` : "no use this month"}</span></span>
              </label>
              <div className="space-y-1"><Label htmlFor={`ai-${a.key}-limit`} className="text-xs">Messages {a.per}</Label><Input id={`ai-${a.key}-limit`} inputMode="numeric" className="h-10 w-full sm:w-32" value={nums[a.limit]} onChange={(e) => setNums({ ...nums, [a.limit]: e.target.value })} /></div>
            </div>
          ); })}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="ai-cap">Monthly spend cap (credits)</Label>
            <Input id="ai-cap" inputMode="decimal" className="h-10" value={nums.monthly_cap_credits} onChange={(e) => setNums({ ...nums, monthly_cap_credits: e.target.value })} />
            <p className="text-xs text-muted-foreground">When the cap is reached the assistant says it is unavailable and gives the company text line, (855) 501-5395.</p>
          </div>
          <div className="rounded-md border p-3" data-testid="ai-usage">
            <p className="text-sm font-medium">Usage this month</p>
            <p className={`text-2xl font-semibold ${over ? "text-destructive" : ""}`}>{spent.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">of {cap} credits</span></p>
            <p className="text-xs text-muted-foreground">{usage.data?.lookups_month ?? 0} lookups this month{over ? " · cap reached, assistant is unavailable" : ""}</p>
          </div>
        </div>
        <div className="space-y-2">
          <label className="flex min-h-11 items-center gap-3"><Switch checked={draft.watch_enabled} onCheckedChange={(v) => setDraft({ ...draft, watch_enabled: v })} aria-label="Watch and alert" /><span><span className="block text-sm font-medium">Watch and alert</span><span className="block text-xs text-muted-foreground">Every 30 minutes, staff bell notices only, plus a 7 AM Central digest. Uses no AI credits.</span></span></label>
          <label className="flex min-h-11 items-center gap-3 opacity-70"><Switch checked={false} disabled aria-label="Summarize admin@ mail" /><span><span className="block text-sm font-medium">Summarize admin@fairfieldrg.com mail into the bell</span><span className="block text-xs text-muted-foreground" data-testid="ai-inbox-waiting">Waiting for DNS: stays off until the reply.fairfieldrg.com inbox is verified and a copy of admin@ is forwarded there.</span></span></label>
        </div>
        {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
        <Button onClick={() => save.mutate()} disabled={save.isPending || !!problem} className="h-11">{save.isPending ? "Saving…" : "Save AI assistant settings"}</Button>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="min-w-0 space-y-2" data-testid="ai-watch-list">
            <p className="text-sm font-medium">Watch: latest flags</p>
            {!issues.data?.length ? <p className="text-sm text-muted-foreground">Nothing flagged yet.</p> : <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">
              {issues.data.map((i) => { const path = safePath(i.link); return <li key={i.id} className="rounded-md border px-3 py-2"><span className="block text-xs text-muted-foreground">{when(i.created_at)} · {i.kind.replace(/_/g, " ")}</span>{path ? <Link to={path} className="break-words text-primary underline underline-offset-2">{i.summary}</Link> : <span className="break-words">{i.summary}</span>}</li>; })}
            </ul>}
          </div>
          <div className="min-w-0 space-y-2" data-testid="ai-call-log">
            <p className="text-sm font-medium">Lookup log (kept 90 days)</p>
            {!calls.data?.length ? <p className="text-sm text-muted-foreground">No lookups yet.</p> : <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">
              {calls.data.map((c) => <li key={c.id} className="rounded-md border px-3 py-2"><span className="block text-xs text-muted-foreground">{when(c.created_at)} · {c.audience}{c.ok ? "" : " · failed"}</span><span className="break-all">{c.tool.replace(/_/g, " ")}{Object.keys(c.args ?? {}).length ? `: ${Object.entries(c.args).map(([k, v]) => `${k.replace(/_/g, " ")} ${String(v).slice(0, 40)}`).join(", ")}` : ""}</span></li>)}
            </ul>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
