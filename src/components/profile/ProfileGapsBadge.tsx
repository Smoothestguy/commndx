import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Send, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useProfileGaps } from "@/hooks/useProfileGaps";
import { GAP_LABEL, countedGaps, type Gap } from "@/lib/profileGaps";
import { previewProfileRequest, sendProfileRequest } from "@/lib/profileUpdateApi";
import { MISSING_PHOTO, NEEDS_FACE_CONSENT } from "@/lib/agencyGaps";

interface Props {
  type: "applicant" | "personnel";
  id: string;
  /** Lists pass the gaps they already loaded in one batch; detail screens let the badge load them. */
  gaps?: Gap[];
  /** Detail screens also say when nothing is missing. */
  showComplete?: boolean;
  /** Lists show the badge only; the request action lives on the detail screens. */
  canRequest?: boolean;
  compact?: boolean;
  /** Agency workers: the only gap is the photo, shown as "Missing: photo"; no "Profile complete" and no FRG profile request. */
  agency?: boolean;
}

const LEVEL: Record<string, string> = { required: "Required", recommended: "Recommended", optional: "Optional" };

/** "Profile incomplete" with the list of what is missing and, for managers, "Request profile update". */
export function ProfileGapsBadge({ type, id, gaps: given, showComplete, canRequest = true, compact, agency }: Props) {
  const loaded = useProfileGaps(type, given ? null : id);
  const gaps = given ?? loaded.data;
  const [requestOpen, setRequestOpen] = useState(false);
  if (!gaps) return null;
  const counted = countedGaps(gaps);
  if (agency) {
    return counted.some((g) => g.gap === "photo") ? (
      <span data-testid="agency-missing-photo" title="A photo is needed before a badge can be printed" className={`inline-flex items-center gap-1 rounded-full border border-amber-500/60 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400 ${compact ? "text-[10px]" : "text-xs"}`}>
        <UserRoundX className="h-3 w-3" /> {MISSING_PHOTO}
      </span>
    ) : gaps.some((g) => g.gap === "biometric_consent") ? (
      <span data-testid="agency-face-consent" title="The photo can print on a badge. It is not used to identify this person until they give the face-photo consent." className={`inline-flex items-center gap-1 rounded-full border border-amber-500/60 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400 ${compact ? "text-[10px]" : "text-xs"}`}>
        <UserRoundX className="h-3 w-3" /> {NEEDS_FACE_CONSENT}
      </span>
    ) : null;
  }
  if (!counted.length) {
    return showComplete ? (
      <Badge variant="outline" className="gap-1 border-emerald-500/50 font-normal text-emerald-600 dark:text-emerald-400" data-testid="profile-complete-badge">
        <CheckCircle2 className="h-3 w-3" /> Profile complete
      </Badge>
    ) : null;
  }
  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" data-testid="profile-incomplete-badge" onClick={(e) => e.stopPropagation()}
            className={`inline-flex items-center gap-1 rounded-full border border-amber-500/60 px-2 py-0.5 font-medium text-amber-600 hover:bg-amber-500/10 dark:text-amber-400 ${compact ? "text-[10px]" : "text-xs"}`}
            aria-label={`Profile incomplete: ${counted.map((g) => GAP_LABEL[g.gap]).join(", ")}`}>
            <UserRoundX className="h-3 w-3" /> Profile incomplete{compact ? "" : ` · ${counted.length}`}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 space-y-3 text-sm" onClick={(e) => e.stopPropagation()}>
          <p className="font-medium">Missing from this profile</p>
          <ul className="space-y-1.5" data-testid="profile-gap-list">
            {gaps.map((g) => (
              <li key={g.gap} className="flex items-start justify-between gap-2">
                <span><span className="font-medium">{GAP_LABEL[g.gap]}</span>{g.reason && <span className="block text-xs text-muted-foreground">{g.reason}</span>}</span>
                <span className={`shrink-0 text-xs ${g.level === "required" ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{LEVEL[g.level]}</span>
              </li>
            ))}
          </ul>
          {canRequest && (
            <Button size="sm" className="w-full" onClick={() => setRequestOpen(true)} data-testid="request-profile-update">
              <Send className="mr-2 h-3.5 w-3.5" /> Request profile update
            </Button>
          )}
        </PopoverContent>
      </Popover>
      {requestOpen && <RequestProfileUpdateDialog type={type} id={id} onClose={() => setRequestOpen(false)} />}
    </>
  );
}

/** Preview first, then one explicit click sends one text with a personal link. Nothing is sent on open. */
function RequestProfileUpdateDialog({ type, id, onClose }: { type: "applicant" | "personnel"; id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const preview = useQuery({ queryKey: ["profile-request-preview", type, id], queryFn: () => previewProfileRequest(type, id), staleTime: 0, retry: false });
  const send = useMutation({
    mutationFn: () => sendProfileRequest(type, id),
    onSuccess: () => { toast.success("Profile update link sent"); void qc.invalidateQueries({ queryKey: ["staff-profile-gaps", type, id] }); onClose(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send the text"),
  });
  const p = preview.data;
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !send.isPending) onClose(); }}>
      <DialogContent className="max-w-md" data-testid="profile-request-dialog">
        <DialogHeader>
          <DialogTitle>Request profile update</DialogTitle>
          <DialogDescription>Sends one text with a personal link. The page shows only what this person is missing.</DialogDescription>
        </DialogHeader>
        {preview.isLoading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : preview.isError || !p ? (
          <p role="alert" className="text-sm text-destructive">Could not load the preview.</p>
        ) : (
          <div className="space-y-3 text-sm">
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Message ({p.language === "es" ? "Spanish" : "English"})</p>
              <pre className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 font-sans text-sm" data-testid="profile-request-preview">{p.message}</pre>
            </div>
            <p className="text-xs text-muted-foreground">Asks for: {p.gaps.map((g) => GAP_LABEL[g.gap]).join(", ") || "nothing"}</p>
            {!p.can_text && <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-sm" data-testid="profile-request-blocked">Can't text this person: {p.reason}.</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={send.isPending}>Cancel</Button>
          <Button onClick={() => send.mutate()} disabled={!p?.can_text || !p?.gaps.length || send.isPending} data-testid="profile-request-send">
            {send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send text to 1 person
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
