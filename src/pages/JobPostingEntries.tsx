import { useSelectedRecord } from "@/hooks/useSelectedRecord";
import { useState, useMemo } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { ArrowLeft, Download, FileText, FileSpreadsheet, File, Code, Send } from "lucide-react";
import { InvitePastWorkersDialog } from "@/components/staffing/InvitePastWorkersDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useApplications,
  useJobPostings,
  useApproveApplication,
  useRejectApplication,
  Application,
} from "@/integrations/supabase/hooks/useStaffingApplications";
import { useApplicationFormTemplates, FormField } from "@/integrations/supabase/hooks/useApplicationFormTemplates";
import { useTaskOrderPositions } from "@/integrations/supabase/hooks/useStaffingApplications";
import { TaskOrderFacts } from "@/components/staffing/TaskOrderFacts";
import { toast } from "sonner";
import { PostingEntriesTable } from "@/components/staffing/PostingEntriesTable";
import { ApplicationDetailDialog } from "@/components/staffing/ApplicationDetailDialog";
import { PositionShortlist } from "@/components/staffing/PositionShortlist";
import { StaleCleanupDialog } from "@/components/staffing/StaleCleanupDialog";
import { isPending, isStale } from "@/lib/applicationScore";
import { useUserRole } from "@/hooks/useUserRole";
import {
  exportApplicationsToCSV,
  exportApplicationsToExcel,
  exportApplicationsToPDF,
  exportApplicationsToJSON,
} from "@/utils/applicationExportUtils";

export default function JobPostingEntries() {
  const { postingId } = useParams<{ postingId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [positionFilter, setPositionFilter] = useState<string>("all");
  const [showDetailDialog, setShowDetailDialog] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showInvitePast, setShowInvitePast] = useState(false);
  const [showCleanup, setShowCleanup] = useState(false);
  const { isAdmin, isManager } = useUserRole();

  const { data: jobPostings } = useJobPostings();
  const { data: formTemplates } = useApplicationFormTemplates();
  const approveApplication = useApproveApplication();
  const rejectApplication = useRejectApplication();

  // Find the current posting
  const currentPosting = jobPostings?.find((p) => p.id === postingId);
  const taskOrder = currentPosting?.project_task_orders;
  const projectName = taskOrder?.projects?.name;
  const formTemplate = formTemplates?.find((t) => t.id === currentPosting?.form_template_id);

  const { data: taskOrderPositions } = useTaskOrderPositions(taskOrder?.id);

  // Fetch applications for this specific posting
  // Filter by status - "active" means non-rejected, "all" includes rejected
  const { data: applications, isLoading } = useApplications({
    postingId,
    status: statusFilter === "all" ? undefined : statusFilter === "active" ? undefined : statusFilter,
  });
  // Selection is an id; the record comes from the live list so the open dialog and the row always agree.
  const [selectedApp, setSelectedApp] = useSelectedRecord<Application>(applications);

  // Further filter for "active" (non-rejected) applications
  const filteredByStatus = useMemo(() => {
    if (!applications) return [];
    if (statusFilter === "active") {
      return applications.filter(app => app.status !== "rejected");
    }
    return applications;
  }, [applications, statusFilter]);

  const staleCount = useMemo(
    () => (currentPosting && !currentPosting.is_open ? (applications ?? []).filter((a) => isStale(a)).length : 0),
    [applications, currentPosting],
  );

  // Get form fields for dynamic columns
  const formFields = useMemo<FormField[]>(() => {
    if (!formTemplate?.fields) return [];
    return formTemplate.fields.filter((f: FormField) => f.type !== "section");
  }, [formTemplate]);

  const filteredApplications = useMemo(() => {
    if (positionFilter === "all") return filteredByStatus;
    return filteredByStatus.filter((app) => {
      const ans = app.answers as Record<string, unknown> | null;
      return typeof ans?.position_applying_for === "string" && ans.position_applying_for === positionFilter;
    });
  }, [filteredByStatus, positionFilter]);


  const handleExportCSV = () => {
    const selected = selectedIds.size > 0
      ? filteredApplications.filter((app) => selectedIds.has(app.id))
      : filteredApplications;
    try {
      exportApplicationsToCSV(selected, formTemplates || []);
      toast.success("Exported to CSV");
    } catch {
      toast.error("Failed to export");
    }
  };

  const handleExportExcel = async () => {
    const selected = selectedIds.size > 0
      ? filteredApplications.filter((app) => selectedIds.has(app.id))
      : filteredApplications;
    try {
      toast.info("Generating Excel with images...");
      await exportApplicationsToExcel(selected, formTemplates || []);
      toast.success("Exported to Excel");
    } catch {
      toast.error("Failed to export");
    }
  };

  const handleExportPDF = () => {
    const selected = selectedIds.size > 0
      ? filteredApplications.filter((app) => selectedIds.has(app.id))
      : filteredApplications;
    try {
      exportApplicationsToPDF(selected, formTemplates || []);
      toast.success("Exported to PDF");
    } catch {
      toast.error("Failed to export");
    }
  };

  const handleExportJSON = () => {
    const selected = selectedIds.size > 0
      ? filteredApplications.filter((app) => selectedIds.has(app.id))
      : filteredApplications;
    try {
      exportApplicationsToJSON(selected);
      toast.success("Exported to JSON");
    } catch {
      toast.error("Failed to export");
    }
  };

  return (
    <div className="container mx-auto py-6 px-4 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              const from = (location.state as { from?: string } | null)?.from;
              if (from) navigate(from);
              else if (window.history.length > 1) navigate(-1);
              else navigate("/staffing/applications");
            }}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              {taskOrder?.title || "All Entries"}
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <p className="text-muted-foreground">{projectName}</p>
              {formTemplate && (
                <Badge variant="outline" className="text-xs">
                  {formTemplate.name}
                </Badge>
              )}
            </div>
            {taskOrder && (
              <TaskOrderFacts
                className="mt-3"
                taskOrder={taskOrder as any}
                positions={taskOrderPositions}
              />
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Download className="h-4 w-4 mr-2" />
                Export {selectedIds.size > 0 ? `(${selectedIds.size})` : "All"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleExportCSV}>
                <FileText className="h-4 w-4 mr-2" />
                Export as CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportExcel}>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                Export as Excel
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportPDF}>
                <File className="h-4 w-4 mr-2" />
                Export as PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportJSON}>
                <Code className="h-4 w-4 mr-2" />
                Export as JSON (Raw Data)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={() => setShowInvitePast(true)} disabled={!currentPosting}>
            <Send className="h-4 w-4 mr-2" />
            Invite past workers
          </Button>
          {(isAdmin || isManager) && staleCount > 0 && (
            <Button variant="outline" onClick={() => setShowCleanup(true)}>
              Clean up {staleCount} stale applicant{staleCount === 1 ? "" : "s"}
            </Button>
          )}
        </div>
      </div>

      {currentPosting && (
        <InvitePastWorkersDialog
          open={showInvitePast}
          onOpenChange={setShowInvitePast}
          posting={currentPosting}
        />
      )}


      {/* Stats + Filters Row */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <div className="text-center">
                <p className="text-2xl font-bold">{filteredApplications.length}</p>
                <p className="text-xs text-muted-foreground">Total Entries</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600">
                  {filteredApplications.filter((a) => a.status === "approved").length}
                </p>
                <p className="text-xs text-muted-foreground">Approved</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-yellow-600">
                  {filteredApplications.filter((a) => isPending(a.status)).length}
                </p>
                <p className="text-xs text-muted-foreground">Pending</p>
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              {taskOrderPositions && taskOrderPositions.length > 0 && (
                <Select value={positionFilter} onValueChange={setPositionFilter}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="All Positions" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Positions</SelectItem>
                    {taskOrderPositions.map((p) => (
                      <SelectItem key={p.id} value={p.position_label}>
                        {p.position_label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[150px]">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active (Hide Rejected)</SelectItem>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="submitted">Submitted</SelectItem>
                  <SelectItem value="reviewing">Reviewing</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
              {selectedIds.size > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedIds(new Set())}
                >
                  Clear Selection
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {taskOrderPositions && taskOrderPositions.length > 0 && statusFilter !== "all" && (
        <Card>
          <CardContent className="pt-6">
            <PositionShortlist
              positions={taskOrderPositions}
              applications={applications ?? []}
              onView={(app) => { setSelectedApp(app); setShowDetailDialog(true); }}
            />
          </CardContent>
        </Card>
      )}

      {/* Entries Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Application Entries</CardTitle>
          <CardDescription>
            Spreadsheet view of all applications with form field data
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <PostingEntriesTable
            applications={filteredApplications}
            formFields={formFields}
            isLoading={isLoading}
            triage
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onViewApplication={(app) => {
              setSelectedApp(app);
              setShowDetailDialog(true);
            }}
            onApprove={(app) => {
              approveApplication
                .mutateAsync({ applicationId: app.id, notes: "" })
                .then(() => toast.success("Application approved!"))
                .catch(() => toast.error("Failed to approve"));
            }}
            onReject={(app) => {
              rejectApplication
                .mutateAsync({ applicationId: app.id, notes: "" })
                .then(() => toast.success("Application rejected"))
                .catch(() => toast.error("Failed to reject"));
            }}
          />
        </CardContent>
      </Card>

      <StaleCleanupDialog postingId={showCleanup ? postingId ?? null : null} title={taskOrder?.title} onClose={() => setShowCleanup(false)} />

      {/* Application Detail Dialog */}
      <ApplicationDetailDialog
        open={showDetailDialog}
        onOpenChange={setShowDetailDialog}
        application={selectedApp}
      />
    </div>
  );
}
