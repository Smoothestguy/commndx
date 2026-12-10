import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fillMergeTags, STALE_CLEANUP_DEFAULT_MESSAGE } from "@/lib/applicationScore";

interface Preview { count: number; textable: number; project_name: string; position: string }

/** Manual, previewed close-out of a closed posting's stale applicants. Texts go out only if the box stays ticked and staff press the button. */
export function StaleCleanupDialog({ postingId, title, onClose }: { postingId: string | null; title?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [message, setMessage] = useState(STALE_CLEANUP_DEFAULT_MESSAGE);
  const [textThem, setTextThem] = useState(true);
  const [running, setRunning] = useState(false);
  useEffect(() => { if (postingId) { setMessage(STALE_CLEANUP_DEFAULT_MESSAGE); setTextThem(true); } }, [postingId]);

  const preview = useQuery({
    queryKey: ["stale-cleanup-preview", postingId],
    enabled: !!postingId,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("recruiting-actions", { body: { action: "cleanup_preview", posting_id: postingId } });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Could not load");
      return data as Preview;
    },
  });
  if (!postingId) return null;
  const p = preview.data;
  const willText = textThem ? p?.textable ?? 0 : 0;

  const run = async () => {
    if (!p) return;
    setRunning(true);
    try {
      const { data, error } = await supabase.functions.invoke("recruiting-actions", {
        body: { action: "cleanup_execute", posting_id: postingId, text_them: textThem && p.textable > 0, message, expected_count: p.count },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Cleanup failed");
      toast.success(`Closed out ${data.closed} applicant${data.closed === 1 ? "" : "s"}${data.sent ? ` · ${data.sent} texted` : ""}${data.failed ? ` · ${data.failed} text${data.failed === 1 ? "" : "s"} failed` : ""}`);
      for (const key of [["applications"], ["stale-postings"], ["applicants"]]) qc.invalidateQueries({ queryKey: key });
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Cleanup failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !running) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Clean up stale applicants</DialogTitle>
          <DialogDescription>{title || p?.position || "Closed posting"} — pending applications older than 14 days.</DialogDescription>
        </DialogHeader>
        {preview.isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : preview.isError || !p ? (
          <p className="text-sm text-destructive">{(preview.error as Error)?.message || "Could not load this posting."}</p>
        ) : p.count === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to clean up on this posting.</p>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">
              <span className="font-semibold">{p.count}</span> applicant{p.count === 1 ? "" : "s"} will be marked <span className="font-medium">Not selected — posting closed</span>. They stay in the Workforce pool for future jobs.
            </p>
            <div className="flex items-start gap-2">
              <Checkbox id="stale-text" checked={textThem} onCheckedChange={(v) => setTextThem(v === true)} disabled={p.textable === 0} />
              <Label htmlFor="stale-text" className="text-sm font-normal leading-snug">
                Text them — <span className="font-medium">{p.textable} of {p.count}</span> will get a text (agreed to texts and have not opted out).
              </Label>
            </div>
            {textThem && p.textable > 0 && (
              <div className="space-y-2">
                <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1000} aria-label="Message" />
                <p className="text-xs text-muted-foreground">Tags: {"{{project_name}}"}, {"{{first_name}}"}, {"{{position}}"}</p>
                <div className="rounded-md border bg-muted/40 p-3 text-sm">
                  <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Preview</div>
                  {fillMergeTags(message, { project_name: p.project_name, first_name: "Alex", position: p.position })}
                </div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={running}>Cancel</Button>
          <Button onClick={run} disabled={running || !p || p.count === 0 || (textThem && p.textable > 0 && !message.trim())}>
            {running && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Close out {p?.count ?? 0}{willText > 0 ? ` · text ${willText}` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
