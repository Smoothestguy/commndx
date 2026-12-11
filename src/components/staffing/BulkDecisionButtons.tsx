import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useApproveApplication, useRejectApplication, type Application } from "@/integrations/supabase/hooks/useStaffingApplications";
import { HireCancelledError } from "@/lib/hireMatch";
import { awaitsDecision } from "@/lib/applicationTabs";
import { resolveSiteChoices, type SiteChoices } from "@/lib/approvalPlacement";
import { askMoveOnApprove, fetchOtherJobs, hasOtherJob, type OtherJobsPreset } from "@/lib/moveOnApprove";

/** Approve or mark Not selected for every ticked row, one after another, after an explicit confirmation. Each row moves tabs as soon as it is saved. */
export function BulkDecisionButtons({ rows, clear }: { rows: Application[]; clear: () => void }) {
  const approve = useApproveApplication();
  const reject = useRejectApplication();
  const [ask, setAsk] = useState<"approve" | "reject" | null>(null);
  const [busy, setBusy] = useState(false);
  const targets = rows.filter((r) => awaitsDecision(r.status));
  if (targets.length === 0) return null;

  const run = async (kind: "approve" | "reject") => {
    setAsk(null); setBusy(true);
    let done = 0; const failed: string[] = [];
    // One combined "Which site?" and "on another job" prompt for everyone, before anything is saved; Cancel stops the whole run.
    const presets: Record<string, OtherJobsPreset> = {};
    let sites: SiteChoices = {};
    if (kind === "approve") {
      try {
        // One "Which site?" question per posting without a site, before anything is saved. It comes first because
        // a different site of the same project counts as another job in the question that follows.
        const picked = await resolveSiteChoices(targets.map((t) => t.id));
        if (!picked) { setBusy(false); return; }
        sites = picked;
        const siteIds = Object.fromEntries(Object.entries(picked).filter(([, c]) => c.location_id).map(([id, c]) => [id, c.location_id as string]));
        const checked = await fetchOtherJobs(targets.map((t) => t.id), {}, siteIds);
        const flagged = checked.filter(hasOtherJob);
        const answer = flagged.length ? await askMoveOnApprove(flagged, flagged.length > 1) : {};
        if (!answer) { setBusy(false); return; }
        for (const c of checked) presets[c.application_id] = { known: c.personnel_ids, moves: answer[c.application_id] ?? [] };
      } catch (e) {
        setBusy(false); toast.error(e instanceof Error ? e.message : "Could not check other jobs"); return;
      }
    }
    for (const app of targets) {
      try {
        if (kind === "approve") await approve.mutateAsync({ applicationId: app.id, notes: "", otherJobs: presets[app.id], site: sites[app.id] });
        else await reject.mutateAsync({ applicationId: app.id, notes: "" });
        done += 1;
      } catch (e) {
        if (!(e instanceof HireCancelledError)) failed.push(`${app.applicants?.first_name ?? ""} ${app.applicants?.last_name ?? ""}`.trim() || "an applicant");
      }
    }
    setBusy(false); clear();
    if (done) toast.success(kind === "approve" ? `${done} approved` : `${done} moved to Not selected`);
    if (failed.length) toast.error(`Could not ${kind === "approve" ? "approve" : "update"} ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? ` and ${failed.length - 3} more` : ""}`);
  };

  return (
    <>
      <Button size="sm" disabled={busy} onClick={() => setAsk("approve")}>{busy ? "Working…" : `Approve ${targets.length}`}</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsk("reject")}>Not selected</Button>
      <AlertDialog open={ask !== null} onOpenChange={(o) => { if (!o) setAsk(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ask === "approve" ? `Approve ${targets.length} ${targets.length === 1 ? "person" : "people"}?` : `Move ${targets.length} to Not selected?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {ask === "approve"
                ? "Each person gets a worker record and the onboarding email, and goes on the roster of the posting's site (pending until onboarding is finished), the same as approving them one at a time. No text messages are sent."
                : "They move to the Not selected tab. Nothing is sent to them."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => ask && run(ask)}>{ask === "approve" ? "Approve" : "Move"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
