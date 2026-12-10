import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";

type Preview = { message: string; total: number; eligible_ids: string[]; skipped: Record<string, number> };
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** People to ask; null = every active worker with no text consent on file. */
  personnelIds: string[] | null;
}

const BATCH = 25;

/**
 * One fixed opt-in text ("Reply YES…") to workers with no text consent. Nothing is sent until staff
 * press Send; the server decides who may get it, and consent is recorded only when the worker replies YES.
 */
export function RequestTextConsentDialog({ open, onOpenChange, personnelIds }: Props) {
  const qc = useQueryClient();
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ sent: number; failed: number; skipped: number; error: string | null } | null>(null);
  useEffect(() => { if (open) { setResult(null); setProgress(0); } }, [open]);

  const idsKey = useMemo(() => (personnelIds ? [...personnelIds].sort().join(",") : "all"), [personnelIds]);
  const preview = useQuery({
    queryKey: ["consent-request-preview", idsKey],
    enabled: open && !result && (personnelIds === null || personnelIds.length > 0),
    staleTime: 0,
    queryFn: async (): Promise<Preview> => {
      const { data, error } = await supabase.functions.invoke("recruiting-actions", { body: { action: "consent_preview", personnel_ids: personnelIds } });
      if (error || data?.error) throw new Error(typeof data?.error === "string" ? data.error : error?.message || "Could not check recipients");
      return data as Preview;
    },
  });
  const targets = preview.data?.eligible_ids ?? [];
  const skipped = Object.entries(preview.data?.skipped ?? {}).sort((a, b) => b[1] - a[1]);

  const send = async () => {
    if (!targets.length) return;
    setSending(true);
    const total = { sent: 0, failed: 0, skipped: 0, error: null as string | null };
    try {
      for (let i = 0; i < targets.length; i += BATCH) {
        const batch = targets.slice(i, i + BATCH);
        const { data, error } = await supabase.functions.invoke("recruiting-actions", { body: { action: "consent_send", personnel_ids: batch } });
        if (error || (data?.error && data?.sent === undefined)) { total.failed += batch.length; total.error = total.error ?? (error?.message || String(data?.error)); }
        else {
          total.sent += data.sent ?? 0; total.failed += data.failed ?? 0; total.skipped += data.skipped ?? 0;
          total.error = total.error ?? data.error ?? null;
        }
        setProgress(Math.round(((i + batch.length) / targets.length) * 100));
      }
      setResult(total);
      if (total.sent) toast.success(`Text consent request: ${total.sent} sent${total.failed ? `, ${total.failed} failed` : ""}`);
      else toast.error("No request was sent", { description: total.error ?? undefined });
      qc.invalidateQueries({ queryKey: ["personnel"] });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!sending) onOpenChange(o); }}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request text consent</DialogTitle>
          <DialogDescription>
            Sends one opt-in text. A worker is marked as agreeing to texts only if they reply YES within 14 days. Sent only when you press Send.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <>
            <p className="rounded-md border bg-muted/40 p-3 text-sm">
              Sent <b>{result.sent}</b> · Failed <b>{result.failed}</b> · Skipped <b>{result.skipped}</b>
              {result.error && <span className="mt-1 block text-xs text-destructive">{result.error}</span>}
            </p>
            <DialogFooter><Button onClick={() => onOpenChange(false)}>Done</Button></DialogFooter>
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              {preview.isFetching ? (
                <span className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking who can get this text…</span>
              ) : preview.isError ? (
                <span className="text-destructive">{(preview.error as Error).message}</span>
              ) : (
                <>
                  <div><b>{targets.length}</b> {targets.length === 1 ? "person" : "people"} will get this text.</div>
                  {skipped.length > 0 && <div className="mt-1 text-xs text-muted-foreground">Skipped: {skipped.map(([reason, n]) => `${n} ${reason}`).join(" · ")}</div>}
                </>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="text-sm font-medium">Message (fixed wording)</div>
              <p className="rounded-md border p-3 text-sm" data-testid="consent-request-text">
                {preview.data?.message ?? "Reply YES to get job alerts from Fairfield Response Group. Msg&data rates may apply. Reply STOP to opt out."}
              </p>
            </div>
            {sending && <Progress value={progress} />}
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
              <Button onClick={send} disabled={sending || preview.isFetching || targets.length === 0}>
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Send to {targets.length}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
