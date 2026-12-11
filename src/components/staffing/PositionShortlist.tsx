import { HireCancelledError } from "@/lib/hireMatch";
import { useState } from "react";
import { CheckCircle, ChevronDown, MessageSquare, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useApproveApplication, useRemoveFromPosting, type Application } from "@/integrations/supabase/hooks/useStaffingApplications";
import { useUserRole } from "@/hooks/useUserRole";
import { breakdownOf, positionScore, topForPosition } from "@/lib/applicationScore";
import { ScoreChip } from "./ScoreChip";
import { TextApplicantDialog } from "./TextApplicantDialog";

interface Props {
  positions: { id: string; position_label: string }[];
  applications: Application[];
  /** Overrides the default one-tap approve (e.g. the project's approval dialog). */
  onApprove?: (app: Application) => void;
  onView?: (app: Application) => void;
}

/** Per position: the ten pending applicants who fit best, with one-tap Approve, Text and Not a fit. */
export function PositionShortlist({ positions, applications, onApprove, onView }: Props) {
  const { isAdmin, isManager } = useUserRole();
  const approve = useApproveApplication();
  const notAFit = useRemoveFromPosting();
  const [textApp, setTextApp] = useState<Application | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!(isAdmin || isManager) || positions.length === 0) return null;

  const run = async (app: Application, kind: "approve" | "reject") => {
    if (kind === "approve" && onApprove) return onApprove(app);
    setBusyId(app.id);
    try {
      if (kind === "approve") { await approve.mutateAsync({ applicationId: app.id, notes: "" }); toast.success("Approved"); }
      else { await notAFit.mutateAsync({ applicationId: app.id }); toast.success("Marked not a fit"); }
    } catch (e) {
      if (!(e instanceof HireCancelledError)) toast.error((e as Error)?.message || "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Best matches</div>
      {positions.map((p) => {
        const top = topForPosition(applications, p, 10);
        return (
          <Collapsible key={p.id} className="rounded-md border">
            <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm">
              <span className="min-w-0 truncate font-medium">Top {Math.min(10, top.length) || 10} · {p.position_label}</span>
              <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                {top.length === 0 ? "No pending applicants" : `${top.length} shown`}
                <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="divide-y border-t">
                {top.map((app) => {
                  const miles = breakdownOf(app).distance_miles;
                  return (
                    <li key={app.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <ScoreChip application={app} score={positionScore(app, p.position_label)} />
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onView?.(app)}>
                        <span className="block truncate text-sm font-medium">{app.applicants?.first_name} {app.applicants?.last_name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[app.applicants?.city, app.applicants?.state].filter(Boolean).join(", ") || "Location unknown"}
                          {typeof miles === "number" ? ` · ${Math.round(miles)} mi` : ""}
                          {app.contacted_at ? " · contacted" : ""}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button size="sm" className="h-9" disabled={busyId === app.id} onClick={() => run(app, "approve")}>
                          <CheckCircle className="mr-1 h-4 w-4" />Approve
                        </Button>
                        <Button size="sm" variant="outline" className="h-9" onClick={() => setTextApp(app)}>
                          <MessageSquare className="mr-1 h-4 w-4" />Text
                        </Button>
                        <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" disabled={busyId === app.id} onClick={() => run(app, "reject")}>
                          <XCircle className="mr-1 h-4 w-4" />Not a fit
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        );
      })}
      <TextApplicantDialog application={textApp} onClose={() => setTextApp(null)} />
    </div>
  );
}
