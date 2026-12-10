import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { Application } from "@/integrations/supabase/hooks/useStaffingApplications";
import { fillMergeTags, hasFlag } from "@/lib/applicationScore";

/** One text to one applicant. Nothing is sent until staff press Send; the exact text is shown first. */
export function TextApplicantDialog({ application, onClose }: { application: Application | null; onClose: () => void }) {
  const qc = useQueryClient();
  const title = application?.job_postings?.project_task_orders?.title ?? "the job";
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (application) setMessage(`Hi {{first_name}}, this is Fairfield Response Group about your application for ${title}. Are you still available? Reply here.`);
  }, [application?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!application) return null;
  const a = application.applicants;
  const blocked = !a?.phone ? "No phone number on file." : hasFlag(application, "cant_text") ? "This applicant opted out of texts." : null;
  const preview = fillMergeTags(message, { first_name: a?.first_name ?? "" });

  const send = async () => {
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("recruiting-actions", {
        body: { action: "text_applicant", application_id: application.id, message },
      });
      if (error || !data?.sent) throw new Error(data?.error || error?.message || "Text failed");
      toast.success(`Text sent to ${a?.first_name ?? "applicant"}`);
      qc.invalidateQueries({ queryKey: ["applications"] });
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Text failed");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !sending) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Text {a?.first_name} {a?.last_name}</DialogTitle>
          <DialogDescription>{a?.phone || "No phone"} · sent only when you press Send.</DialogDescription>
        </DialogHeader>
        {blocked ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{blocked}</p>
        ) : (
          <div className="space-y-3">
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1000} aria-label="Message" />
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Preview</div>
              {preview || <span className="text-muted-foreground">Nothing to send</span>}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button onClick={send} disabled={sending || !!blocked || !message.trim()}>
            {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send text
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
