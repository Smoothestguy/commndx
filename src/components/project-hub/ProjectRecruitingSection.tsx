import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LinkRow } from "@/components/links/LinkList";
import { buildApplyShareUrl, buildApplyUrl } from "@/lib/applyLinks";
import { CopyLinkForMenu } from "@/components/staffing/CopyLinkForMenu";
import { ProjectRecruitingMetrics } from "@/components/staffing/RecruitingMetrics";

import {
  Briefcase,
  Plus,
  Copy,
  ExternalLink,
  Settings,
  Send,
  Loader2,
  UserPlus,
  Users,
  ClipboardList,
} from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";

import {
  useTaskOrders,
  useCreateJobPosting,
  useToggleJobPosting,
  useApplications,
  type TaskOrder,
  type TaskOrderPosition,
  type JobPosting,
  type Application,
} from "@/integrations/supabase/hooks/useStaffingApplications";
import { useCompanySettings } from "@/integrations/supabase/hooks/useCompanySettings";
import { TaskOrderFacts } from "@/components/staffing/TaskOrderFacts";
import { TaskOrderWizard } from "@/components/staffing/TaskOrderWizard";
import { InviteNearbyApplicantsDialog } from "@/components/staffing/InviteNearbyApplicantsDialog";
import { InvitePastWorkersDialog } from "@/components/staffing/InvitePastWorkersDialog";
import { ProjectApplicantsSection } from "@/components/project-hub/ProjectApplicantsSection";
import { InviteFunnelBadge } from "@/components/workforce/InviteFunnelBadge";
import { ProjectJoinLinks } from "./ProjectJoinLinks";
import { PositionShortlist } from "@/components/staffing/PositionShortlist";
import { RecallPanel } from "@/components/staffing/RecallPanel";
import { StaleCleanupDialog } from "@/components/staffing/StaleCleanupDialog";
import { isPending, isStale } from "@/lib/applicationScore";
import { useUserRole } from "@/hooks/useUserRole";

interface Props {
  projectId: string;
}


function normPos(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : "";
}

interface TaskOrderCardProps {
  taskOrder: TaskOrder;
  posting: JobPosting | null;
  positions: TaskOrderPosition[];
  applications: Application[];
  defaultFormTemplateId: string | null;
  onEditTaskOrder: (t: TaskOrder) => void;
}

function TaskOrderCard({
  taskOrder,
  posting,
  positions,
  applications,
  defaultFormTemplateId,
  onEditTaskOrder,
}: TaskOrderCardProps) {
  const createPosting = useCreateJobPosting();
  const togglePosting = useToggleJobPosting();

  const navigate = useNavigate();
  const [inviteNearbyOpen, setInviteNearbyOpen] = useState(false);
  const [invitePastOpen, setInvitePastOpen] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const { isAdmin, isManager } = useUserRole();
  const staleCount = posting && !posting.is_open ? applications.filter((a) => isStale(a)).length : 0;

  // Copy = direct link, QR = its own tag, so each application records how it arrived.
  const applyUrl = posting ? buildApplyUrl(posting.public_token, "direct") : "";
  const qrUrl = posting ? buildApplyUrl(posting.public_token, "qr") : "";
  const previewUrl = posting ? buildApplyUrl(posting.public_token) : "";

  // approved-per-position tallies
  const approved = applications.filter((a) => a.status === "approved");
  const pendingCount = applications.filter((a) => isPending(a.status)).length;
  const positionCounts = useMemo(() => {
    const map = new Map<string, number>();
    let unassigned = 0;
    const knownLabels = new Set(positions.map((p) => normPos(p.position_label)));
    const labelById = new Map(positions.map((p) => [p.id, normPos(p.position_label)]));
    for (const app of approved) {
      const ans = app.answers as Record<string, unknown> | null;
      // The exact position chosen (position_id) first; the typed label is the fallback for older applications.
      const raw = labelById.get((app as { position_id?: string | null }).position_id ?? "") ?? normPos(ans?.position_applying_for);
      if (raw && knownLabels.has(raw)) {
        map.set(raw, (map.get(raw) ?? 0) + 1);
      } else {
        unassigned += 1;
      }
    }
    return { map, unassigned };
  }, [approved, positions]);

  const totalHeadcount = positions.reduce((s, p) => s + (p.headcount || 0), 0);
  const totalApproved = approved.length;
  const allFilled = totalHeadcount > 0 && totalApproved >= totalHeadcount;

  const postingForInvite = posting
    ? {
        ...posting,
        project_task_orders: {
          ...taskOrder,
          projects: (taskOrder as any).projects,
        },
        positions,
      }
    : null;

  const handleCreatePosting = async () => {
    try {
      await createPosting.mutateAsync({
        taskOrderId: taskOrder.id,
        formTemplateId: defaultFormTemplateId || undefined,
      });
      toast.success("Posting created — apply link is now active");
    } catch (e: any) {
      toast.error(e.message || "Failed to create posting");
    }
  };

  const handleToggleOpen = async (isOpen: boolean) => {
    if (!posting) return;
    try {
      await togglePosting.mutateAsync({ id: posting.id, is_open: isOpen });
      toast.success(isOpen ? "Posting reopened" : "Posting closed");
    } catch (e: any) {
      toast.error(e.message || "Failed to update posting");
    }
  };

  const handleCopy = () => {
    if (!applyUrl) return;
    navigator.clipboard.writeText(applyUrl);
    toast.success("Apply link copied");
  };

  const handleCopyShare = () => {
    if (!posting) return;
    navigator.clipboard.writeText(buildApplyShareUrl(posting.public_token, "direct"));
    toast.success("Share link copied — previews show the job details");
  };


  return (
    <Card className="border-l-4 border-l-primary/60">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base flex items-center gap-2">
              {taskOrder.title}
              <Badge variant="outline" className="text-xs capitalize">
                {taskOrder.status}
              </Badge>
              {posting && (
                <Badge
                  variant="outline"
                  className={
                    posting.is_open
                      ? "text-xs bg-green-500/10 text-green-700 dark:text-green-300 border-green-500/30"
                      : "text-xs bg-muted text-muted-foreground"
                  }
                >
                  {posting.is_open ? "Open" : "Closed"}
                </Badge>
              )}
              {totalHeadcount > 0 && (
                <Badge variant="secondary" className="text-xs">
                  {totalApproved} / {totalHeadcount} hired
                </Badge>
              )}
              {pendingCount > 0 && (
                <Badge variant="outline" className="text-xs">
                  {pendingCount} pending review
                </Badge>
              )}
            </CardTitle>
            <TaskOrderFacts className="mt-2" taskOrder={taskOrder} />
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => onEditTaskOrder(taskOrder)}>
              <Settings className="h-4 w-4 mr-1" />
              Edit details
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Apply link block */}
        {posting ? (
          <div className="rounded-md border bg-muted/30 p-3">
            <div className="space-y-2">
              <LinkRow label="Apply link" meta={posting.is_open ? "Accepting applications" : "Closed"} url={qrUrl} copyText={applyUrl} qrTitle="Apply link" />
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={handleCopy}>
                    <Copy className="h-4 w-4 mr-1" />
                    Copy
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleCopyShare}
                    title="Copy share link (with preview) — shows job details when texted or posted"
                  >
                    <Copy className="h-4 w-4 mr-1" />
                    Copy share link
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(previewUrl, "_blank")}
                  >
                    <ExternalLink className="h-4 w-4 mr-1" />
                    Open
                  </Button>
                  <CopyLinkForMenu token={posting.public_token} />
                  <Button size="sm" variant="outline" onClick={() => setInviteNearbyOpen(true)}>
                    <Send className="h-4 w-4 mr-1" />
                    Invite Nearby
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setInvitePastOpen(true)}>
                    <UserPlus className="h-4 w-4 mr-1" />
                    Invite Past Workers
                  </Button>
                  <Button
                    size="sm"
                    onClick={() =>
                      navigate(`/staffing/applications/posting/${posting.id}`, {
                        state: { from: `/projects/${taskOrder.project_id}#recruiting` },
                      })
                    }
                  >
                    <ClipboardList className="h-4 w-4 mr-1" />
                    View applicants ({applications.length})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/workforce?posting=${posting.id}`)}
                  >
                    <Users className="h-4 w-4 mr-1" />
                    Find candidates
                  </Button>
                  <InviteFunnelBadge jobPostingId={posting.id} />
                  {(isAdmin || isManager) && staleCount > 0 && (
                    <Button size="sm" variant="outline" onClick={() => setCleanupOpen(true)}>
                      Clean up {staleCount} stale applicant{staleCount === 1 ? "" : "s"}
                    </Button>
                  )}
                  <div className="flex items-center gap-2 ml-auto">
                    <Label htmlFor={`open-${posting.id}`} className="text-xs">
                      Accepting applications
                    </Label>
                    <Switch
                      id={`open-${posting.id}`}
                      checked={posting.is_open}
                      onCheckedChange={handleToggleOpen}
                      disabled={togglePosting.isPending}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground flex items-center justify-between gap-2">
            <span>No posting yet — applicants can’t apply until one exists.</span>
            <Button size="sm" onClick={handleCreatePosting} disabled={createPosting.isPending}>
              {createPosting.isPending ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : (
                <Plus className="h-4 w-4 mr-1" />
              )}
              Create posting & apply link
            </Button>
          </div>
        )}

        {posting && positions.length === 0 && (
          <div role="alert" data-testid="no-positions-warning" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm">
            <span>This posting has no positions. Applicants can't pick a role, and the public page shows no openings or pay.</span>
            {(isAdmin || isManager) && (
              <Button size="sm" variant="outline" onClick={() => onEditTaskOrder(taskOrder)}>Add positions</Button>
            )}
          </div>
        )}

        {/* Positions progress */}
        {positions.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Positions
            </div>
            <div className="space-y-2">
              {positions.map((p) => {
                const key = normPos(p.position_label);
                const filled = positionCounts.map.get(key) ?? 0;
                const pct = p.headcount > 0 ? Math.min(100, (filled / p.headcount) * 100) : 0;
                return (
                  <div key={p.id} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium truncate">{p.position_label}</span>
                        {p.advertised_pay_rate != null && p.show_pay_publicly !== false && (
                          <span className="text-xs text-muted-foreground">
                            ${Number(p.advertised_pay_rate).toFixed(2)}/hr
                          </span>
                        )}
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {filled} of {p.headcount} hired
                      </span>
                    </div>
                    <Progress value={pct} className="h-2" />
                  </div>
                );
              })}
              {positionCounts.unassigned > 0 && (
                <div className="text-xs text-muted-foreground italic">
                  + {positionCounts.unassigned} approved with no matching position
                </div>
              )}
            </div>

            {allFilled && posting?.is_open && (
              <div className="mt-2 rounded-md border bg-amber-500/10 border-amber-500/30 px-3 py-2 flex items-center justify-between gap-2 text-sm">
                <span>All positions filled — close applications?</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleToggleOpen(false)}
                  disabled={togglePosting.isPending}
                >
                  Close posting
                </Button>
              </div>
            )}
          </div>
        )}
        {positions.length > 0 && (isAdmin || isManager) && (
          <RecallPanel taskOrderId={taskOrder.id} hiredByPosition={positionCounts.map} />
        )}
        {posting && positions.length > 0 && pendingCount > 0 && (
          <PositionShortlist
            positions={positions}
            applications={applications}
            onView={() => navigate(`/staffing/applications/posting/${posting.id}`, { state: { from: `/projects/${taskOrder.project_id}#recruiting` } })}
          />
        )}
      </CardContent>

      <StaleCleanupDialog postingId={cleanupOpen && posting ? posting.id : null} title={taskOrder.title} onClose={() => setCleanupOpen(false)} />

      {postingForInvite && (
        <>
          <InviteNearbyApplicantsDialog
            open={inviteNearbyOpen}
            onOpenChange={setInviteNearbyOpen}
            posting={postingForInvite}
          />
          <InvitePastWorkersDialog
            open={invitePastOpen}
            onOpenChange={setInvitePastOpen}
            posting={postingForInvite}
          />
        </>
      )}
    </Card>
  );
}

export function ProjectRecruitingSection({ projectId }: Props) {
  const queryClient = useQueryClient();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editing, setEditing] = useState<TaskOrder | null>(null);

  const { data: taskOrders = [], isLoading: loadingTOs } = useTaskOrders(projectId);
  const { data: settings } = useCompanySettings();
  const { data: applications = [] } = useApplications({ projectId });

  const taskOrderIds = useMemo(() => taskOrders.map((t) => t.id), [taskOrders]);

  const { data: postings = [] } = useQuery({
    queryKey: ["project-recruiting-postings", projectId, taskOrderIds],
    enabled: taskOrderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("job_postings")
        .select("*")
        .in("task_order_id", taskOrderIds);
      if (error) throw error;
      return data as JobPosting[];
    },
  });

  const { data: allPositions = [] } = useQuery({
    queryKey: ["project-recruiting-positions", projectId, taskOrderIds],
    enabled: taskOrderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_order_positions")
        .select("*")
        .in("task_order_id", taskOrderIds);
      if (error) throw error;
      return data as TaskOrderPosition[];
    },
  });

  // Invalidate downstream when new posting/positions may have appeared
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ["project-recruiting-postings", projectId] });
  }, [taskOrders.length, queryClient, projectId]);

  const defaultTemplateId = (settings as any)?.default_form_template_id ?? null;

  const handleEdit = (t: TaskOrder) => {
    setEditing(t);
    setWizardOpen(true);
  };
  const handleAdd = () => {
    setEditing(null);
    setWizardOpen(true);
  };

  return (
    <section id="recruiting" className="scroll-mt-24">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Briefcase className="h-5 w-5 text-primary" />
              Recruiting
              {taskOrders.length > 0 && (
                <Badge variant="secondary" className="ml-1">
                  {taskOrders.length} task order{taskOrders.length === 1 ? "" : "s"}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Postings, positions, invites and applicant pipeline for this project.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <ProjectJoinLinks projectId={projectId} />
          <Button size="sm" onClick={handleAdd}>
            <Plus className="h-4 w-4 mr-1" />
            Add Crew / Scope
          </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <ProjectRecruitingMetrics projectId={projectId} />
          {loadingTOs ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : taskOrders.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              No task orders yet. Click <span className="font-medium">Add Crew / Scope</span> to
              create your first hiring scope.
            </div>
          ) : (
            <div className="space-y-4">
              {taskOrders.map((t) => {
                const posting = postings.find((p) => p.task_order_id === t.id) ?? null;
                const positions = allPositions.filter((p) => p.task_order_id === t.id);
                const apps = posting
                  ? applications.filter((a) => a.job_posting_id === posting.id)
                  : [];
                return (
                  <TaskOrderCard
                    key={t.id}
                    taskOrder={t}
                    posting={posting}
                    positions={positions}
                    applications={apps}
                    defaultFormTemplateId={defaultTemplateId}
                    onEditTaskOrder={handleEdit}
                  />
                );
              })}
            </div>
          )}

          <Separator />

          {/* Pipeline — reuse existing project applicants section (list + detail dialog) */}
          <ProjectApplicantsSection projectId={projectId} hideAddButton />
        </CardContent>
      </Card>

      <TaskOrderWizard
        open={wizardOpen}
        onOpenChange={(o) => {
          setWizardOpen(o);
          if (!o) setEditing(null);
        }}
        mode={editing ? "edit" : "create"}
        taskOrder={editing}
        defaultProjectId={projectId}
      />
    </section>
  );
}
