import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Loader2, Mail, MessageSquare, Moon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { COMPANY_TEXT_E164, formatPhone } from "@/lib/emailTemplates";
import { LINK, NEXT_STEP_MAX, STAGE_LABEL, stepTextProblem, type Stage, type StepLang } from "../../../supabase/functions/_shared/nextStep";

interface Person { personnel_id: string; name: string; text: boolean; email: boolean; line: string; notes: string[]; to: string }
interface Group { key: string; stage: Stage; lang: StepLang; text: string; people: Person[] }
interface Preview { site: string; quiet: boolean; test_site: boolean; groups: Group[]; missing: { personnel_id: string; name: string; reason: string }[] }
interface Result { personnel_id: string; status: string; reason?: string; text?: string | null; email?: string | null }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("send-site-assignment-sms", { body: { action: "next_step", ...body } });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) { const raw = await error.context.text(); try { message = JSON.parse(raw).error ?? raw; } catch { message = raw; } }
    throw new Error(message);
  }
  return data as T;
}

/** After "Assign to site": staff read the exact message each person would get, may edit it, then Send or Skip. Nothing is sent on its own. */
export function SendNextStepDialog({ open, onOpenChange, locationId, personnelIds }: { open: boolean; onOpenChange: (open: boolean) => void; locationId: string; personnelIds: string[] }) {
  const queryClient = useQueryClient();
  const ids = useMemo(() => [...new Set(personnelIds)].sort(), [personnelIds]);
  const preview = useQuery({
    queryKey: ["next-step-preview", locationId, ids],
    enabled: open && ids.length > 0,
    staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: false,
    queryFn: () => call<Preview>({ mode: "preview", location_id: locationId, personnel_ids: ids }),
  });
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Set<string>>(new Set());
  useEffect(() => { if (preview.data) { setTexts(Object.fromEntries(preview.data.groups.map((g) => [g.key, g.text]))); setOff(new Set()); } }, [preview.data]);

  const groups = preview.data?.groups ?? [];
  const chosen = (g: Group) => g.people.filter((p) => (p.text || p.email) && !off.has(p.personnel_id));
  const total = groups.reduce((n, g) => n + chosen(g).length, 0);
  const problems = Object.fromEntries(groups.map((g) => [g.key, chosen(g).some((p) => p.text) ? stepTextProblem(texts[g.key] ?? g.text) : null]));
  const blocked = Object.values(problems).some(Boolean);

  const send = useMutation({
    mutationFn: () => call<{ results: Result[] }>({ mode: "send", location_id: locationId,
      groups: groups.filter((g) => chosen(g).length > 0).map((g) => ({ key: g.key, text: texts[g.key] ?? g.text, personnel_ids: chosen(g).map((p) => p.personnel_id) })) }),
    onSuccess: ({ results }) => {
      const nameOf = (id: string) => groups.flatMap((g) => g.people).find((p) => p.personnel_id === id)?.name ?? "Person";
      const sent = results.filter((r) => r.status === "sent");
      const rest = results.filter((r) => r.status !== "sent");
      if (sent.length) toast.success(sent.length === 1 ? `Sent to ${nameOf(sent[0].personnel_id)}${sent[0].reason ? ` — ${sent[0].reason}` : ""}` : `Sent to ${sent.length} people`);
      for (const r of rest) toast.error(`${nameOf(r.personnel_id)}: ${r.reason ?? "not sent"}`);
      for (const key of ["site-texts", "assignment-confirmations", "applications-phone", "location-assignments"]) void queryClient.invalidateQueries({ queryKey: [key] });
      if (rest.some((r) => r.status === "changed")) void preview.refetch(); else onOpenChange(false);
    },
    onError: (e: Error) => toast.error(`Nothing was sent: ${e.message}`),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!send.isPending) onOpenChange(v); }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6" data-testid="next-step-dialog">
        <DialogHeader className="text-left">
          <DialogTitle>Send next step</DialogTitle>
          <DialogDescription>The assignment is saved. Nothing goes out unless you press Send. No street address or clock-in link is sent: people get one personal link. Texts come from the company line {formatPhone(COMPANY_TEXT_E164)}.</DialogDescription>
        </DialogHeader>

        {preview.isLoading ? <div className="space-y-2">{[0, 1].map((k) => <Skeleton key={k} className="h-24 w-full" />)}</div>
          : preview.error ? <p role="alert" className="text-sm text-destructive">The message could not be prepared. <Button variant="link" className="h-auto p-0" onClick={() => void preview.refetch()}>Retry</Button></p>
          : (
            <div className="space-y-4">
              {preview.data?.quiet && <p className="flex items-start gap-2 rounded-md border p-2 text-xs text-muted-foreground"><Moon className="mt-0.5 h-3.5 w-3.5 shrink-0" />Quiet hours at the site (9 PM–7 AM): texts are held. Open Assign to site again after 7 AM and use “Send next step” next to their site.</p>}
              {preview.data?.test_site && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Test site: nothing can be sent from it.</p>}
              {groups.map((g) => {
                const value = texts[g.key] ?? g.text;
                const anyEmail = g.people.some((p) => p.email);
                return (
                  <section key={g.key} aria-label={STAGE_LABEL[g.stage]} className="space-y-2 rounded-md border p-3" data-testid="next-step-group">
                    <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">{STAGE_LABEL[g.stage]}<Badge variant="outline" className="text-[10px] font-normal">{g.lang === "es" ? "Español" : "English"}</Badge></h3>
                    <Textarea aria-label={`Text message (${g.lang === "es" ? "Spanish" : "English"})`} value={value} rows={4} maxLength={NEXT_STEP_MAX} onChange={(e) => setTexts((t) => ({ ...t, [g.key]: e.target.value }))} className="text-sm" />
                    <p className="text-xs text-muted-foreground">{LINK} becomes each person's own private link. {value.length}/{NEXT_STEP_MAX}{value !== g.text && <Button variant="link" className="ml-2 h-auto p-0 text-xs" onClick={() => setTexts((t) => ({ ...t, [g.key]: g.text }))}>Reset wording</Button>}</p>
                    {problems[g.key] && <p role="alert" className="text-xs text-destructive">{problems[g.key]}</p>}
                    {anyEmail && <p className="text-xs text-muted-foreground">The email uses the wording saved in Settings → Emails ({g.stage === "onboarding" ? "Onboarding link" : "Booked on a site"}).</p>}
                    <ul className="space-y-1">
                      {g.people.map((p) => {
                        const can = p.text || p.email;
                        return (
                          <li key={p.personnel_id}>
                            <label className="flex min-h-11 items-start gap-2 text-sm">
                              <Checkbox className="mt-1" disabled={!can} checked={can && !off.has(p.personnel_id)} aria-label={`Send to ${p.name}`}
                                onCheckedChange={(v) => setOff((s) => { const n = new Set(s); if (v === true) n.delete(p.personnel_id); else n.add(p.personnel_id); return n; })} />
                              <span className="min-w-0 flex-1">
                                <span className="block break-words font-medium">{p.name}</span>
                                <span className={`flex flex-wrap items-center gap-1 text-xs ${can ? "text-muted-foreground" : "text-destructive"}`} data-testid="channel-line">
                                  {p.text && <MessageSquare className="h-3 w-3" />}{p.email && <Mail className="h-3 w-3" />}{p.line}{p.to ? ` · ${p.to}` : ""}
                                </span>
                                {can && p.notes.length > 0 && <span className="block text-xs text-muted-foreground">Not used: {p.notes.join("; ")}</span>}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              {(preview.data?.missing.length ?? 0) > 0 && <p className="text-xs text-muted-foreground">No message for: {preview.data!.missing.map((m) => `${m.name} (${m.reason})`).join(", ")}.</p>}
              {groups.length === 0 && !preview.data?.missing.length && <p className="text-sm text-muted-foreground">There is no one to message.</p>}
            </div>
          )}

        <div className="flex gap-2 pt-2">
          <Button variant="outline" className="h-11 flex-1 sm:h-10" disabled={send.isPending} onClick={() => onOpenChange(false)}>Skip</Button>
          <Button className="h-11 flex-1 sm:h-10" disabled={!total || blocked || send.isPending || preview.isFetching || !!preview.data?.test_site} onClick={() => send.mutate()}>
            {send.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Send{total > 1 ? ` (${total})` : ""}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
