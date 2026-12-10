import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_AVAILABILITY_TEXT } from "@/lib/availability";

type Scope = "selected" | "filtered" | "all";
type Preview = { eligible: number; eligible_ids: string[]; skipped: Record<string, number> };
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIds: string[];
  filteredIds: string[];
}

const BATCH = 25;

/** Availability check-in. Nothing is sent until staff press Send; the server decides who is allowed to get it. */
export function AskAvailabilityDialog({ open, onOpenChange, selectedIds, filteredIds }: Props) {
  const qc = useQueryClient();
  const [scope, setScope] = useState<Scope>("filtered");
  const [message, setMessage] = useState(DEFAULT_AVAILABILITY_TEXT);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ sent: number; failed: number; skipped: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope(selectedIds.length ? "selected" : "filtered");
    setMessage(DEFAULT_AVAILABILITY_TEXT);
    setResult(null);
    setProgress(0);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const ids = scope === "selected" ? selectedIds : scope === "filtered" ? filteredIds : null;
  const idsKey = useMemo(() => (ids ? [...ids].sort().join(",") : "all"), [ids]);
  const preview = useQuery({
    queryKey: ["availability-preview", scope, idsKey],
    enabled: open && !result && (ids === null || ids.length > 0),
    staleTime: 0,
    queryFn: async (): Promise<Preview> => {
      const { data, error } = await supabase.functions.invoke("recruiting-actions", {
        body: { action: "availability_preview", applicant_ids: ids },
      });
      if (error || data?.error) throw new Error(typeof data?.error === "string" ? data.error : error?.message || "Could not check recipients");
      return data as Preview;
    },
  });
  const count = ids !== null && ids.length === 0 ? 0 : preview.data?.eligible ?? 0;
  const skipped = Object.entries(preview.data?.skipped ?? {}).sort((a, b) => b[1] - a[1]);

  const send = async () => {
    const targets = preview.data?.eligible_ids ?? [];
    if (!targets.length || !message.trim()) return;
    setSending(true);
    const total = { sent: 0, failed: 0, skipped: 0 };
    try {
      for (let i = 0; i < targets.length; i += BATCH) {
        const batch = targets.slice(i, i + BATCH);
        const { data, error } = await supabase.functions.invoke("recruiting-actions", {
          body: { action: "availability_send", applicant_ids: batch, message },
        });
        if (error || data?.error) total.failed += batch.length;
        else {
          total.sent += data.sent ?? 0;
          total.failed += data.failed ?? 0;
          total.skipped += data.skipped ?? 0;
        }
        setProgress(Math.round(((i + batch.length) / targets.length) * 100));
      }
      setResult(total);
      toast.success(`Availability text: ${total.sent} sent${total.failed ? `, ${total.failed} failed` : ""}`);
      qc.invalidateQueries({ queryKey: ["workforce-pool"] });
      qc.invalidateQueries({ queryKey: ["applicant-messages"] });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!sending) onOpenChange(o); }}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ask availability</DialogTitle>
          <DialogDescription>
            Texts a 1 / 2 / 3 question. Replies update each person's availability automatically. Sent only when you press Send.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <>
            <p className="rounded-md border bg-muted/40 p-3 text-sm">
              Sent <b>{result.sent}</b> · Failed <b>{result.failed}</b> · Skipped <b>{result.skipped}</b>
            </p>
            <DialogFooter><Button onClick={() => onOpenChange(false)}>Done</Button></DialogFooter>
          </>
        ) : (
          <div className="space-y-4">
            <RadioGroup value={scope} onValueChange={(v) => setScope(v as Scope)} className="space-y-1.5" disabled={sending}>
              {selectedIds.length > 0 && (
                <div className="flex items-center gap-2"><RadioGroupItem value="selected" id="ask-selected" /><Label htmlFor="ask-selected" className="font-normal">Selected ({selectedIds.length})</Label></div>
              )}
              <div className="flex items-center gap-2"><RadioGroupItem value="filtered" id="ask-filtered" /><Label htmlFor="ask-filtered" className="font-normal">Current list ({filteredIds.length})</Label></div>
              <div className="flex items-center gap-2"><RadioGroupItem value="all" id="ask-all" /><Label htmlFor="ask-all" className="font-normal">All with text consent</Label></div>
            </RadioGroup>

            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              {preview.isFetching ? (
                <span className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking who can get this text…</span>
              ) : preview.isError ? (
                <span className="text-destructive">{(preview.error as Error).message}</span>
              ) : (
                <>
                  <div><b>{count}</b> {count === 1 ? "person" : "people"} will get this text.</div>
                  {skipped.length > 0 && (
                    <div className="mt-1 text-xs text-muted-foreground">
                      Skipped: {skipped.map(([reason, n]) => `${n} ${reason}`).join(" · ")}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ask-message">Message</Label>
              <Textarea id="ask-message" rows={4} maxLength={600} value={message} onChange={(e) => setMessage(e.target.value)} disabled={sending} />
              <p className="text-xs text-muted-foreground">Keep "Reply 1 / 2 / 3" in the text so answers are understood.</p>
            </div>

            {sending && <Progress value={progress} />}
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
              <Button onClick={send} disabled={sending || preview.isFetching || count === 0 || !message.trim()}>
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Send to {count}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
