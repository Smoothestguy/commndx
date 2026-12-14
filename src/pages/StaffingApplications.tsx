import { HireCancelledError } from "@/lib/hireMatch";
import { useSelectedRecord } from "@/hooks/useSelectedRecord";
import { useSessionState } from "@/hooks/useSessionState";
import { useTransientSelection } from "@/hooks/useTransientSelection";
import { useState, useMemo, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { buildApplyUrl, buildApplyShareUrl } from "@/lib/applyLinks";
import { supabase } from "@/integrations/supabase/client";


import { 
  Search, 
  Plus,
  Copy,
  ExternalLink,
  FileText,
  Pencil,
  Settings,
  Download,
  FileSpreadsheet,
  File,
  Table as TableIcon,
  Check,
  MapPin,
  ChevronDown,
  Send,
  MessageSquare,
  Users,

  ShieldAlert,
} from "lucide-react";
import { StaleApplicationsCard } from "@/components/staffing/StaleApplicationsCard";
import { CopyLinkForMenu } from "@/components/staffing/CopyLinkForMenu";
import { CompanyRecruitingMetricsCard } from "@/components/staffing/RecruitingMetrics";
import { useWatchdogPostingAlerts } from "@/hooks/useApplicationWatchdog";
import { InviteCandidatesDialog } from "@/components/invite/InviteCandidatesDialog";
import { QuickApplyStats } from "@/components/staffing/QuickApplyStats";
import { InviteFunnelBadge } from "@/components/workforce/InviteFunnelBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useProjects } from "@/integrations/supabase/hooks/useProjects";
import {
  useTaskOrders,
  useJobPostings,
  useCreateJobPosting,
  useUpdateJobPosting,
  useApproveApplicationWithType,
  useRejectApplication,
  useRevokeApproval,
  useReverseApprovalWithReason,
  Application,
  TaskOrder,
} from "@/integrations/supabase/hooks/useStaffingApplications";
import { useToggleApplicationContacted } from "@/integrations/supabase/hooks/useApplicationNotes";
import { useApplicationFormTemplates } from "@/integrations/supabase/hooks/useApplicationFormTemplates";
import { toast } from "sonner";
import { NeedsSiteList } from "@/components/staffing/NeedsSiteList";
import { useUserRole } from "@/hooks/useUserRole";
import { AssignToSiteDialog, type AssignPerson } from "@/components/staffing/AssignToSiteDialog";
import { useApplicationFoldScope, useApplicationTabCounts, useApplicationsPage } from "@/hooks/useApplicationsPaged";
import { useApplicantThumbs } from "@/hooks/useApplicationCardExtras";
import { DESKTOP_DEFAULT_SIZE, DESKTOP_SIZE_KEY, pageWindow, readPageSize, savePageSize } from "@/lib/pageSize";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { postingMatches, postingPlace } from "@/lib/postingSearch";
import { APP_TABS, type AppTab } from "@/lib/applicationTabs";
import { useApplicantSortFilter } from "@/hooks/useApplicantSortFilter";
import { SortFilterControl, SortFilterChips } from "@/components/staffing/SortFilterControl";
import { ApplicationsTable } from "@/components/staffing/ApplicationsTable";
import { TablePagination } from "@/components/shared/TablePagination";
import { ApplicationDetailDialog } from "@/components/staffing/ApplicationDetailDialog";
import {
  exportApplicationsToCSV,
  exportApplicationsToExcel,
  exportApplicationsToPDF,
} from "@/utils/applicationExportUtils";
import { ApprovalTypeSelectionDialog, RecordType } from "@/components/personnel/ApprovalTypeSelectionDialog";
import { ReverseApprovalDialog } from "@/components/personnel/ReverseApprovalDialog";
import { TaskOrderWizard } from "@/components/staffing/TaskOrderWizard";
import { TaskOrderFacts } from "@/components/staffing/TaskOrderFacts";

const EXPERIENCE_OPTIONS = [
  { key: "all", label: "All Experience" },
  { key: "Event setup / teardown", label: "Event Setup / Tear down" },
  { key: "Tent installation", label: "Tent Installation" },
  { key: "Forklift / equipment operation", label: "Forklift / Equipment" },
  { key: "None of the above", label: "No Prior Experience" },
];

// Helper to find experience array from application answers
const findExperienceArray = (
  answers: Record<string, unknown> | null,
  formTemplates: Array<{ id: string; fields: Array<{ id: string; type: string; label: string }> }> | undefined,
  formTemplateId: string | null | undefined
): string[] | null => {
  if (!answers || !formTemplates || !formTemplateId) return null;
  
  const template = formTemplates.find(t => t.id === formTemplateId);
  if (!template) return null;
  
  // Find multiselect field with "experience" in the label
  const experienceField = template.fields.find(
    f => f.type === "multiselect" && f.label.toLowerCase().includes("experience")
  );
  
  if (!experienceField) return null;
  
  const value = answers[experienceField.id];
  return Array.isArray(value) ? value : null;
};

const SCOPE_PARAMS = ["project", "location", "posting"] as const;

export default function StaffingApplications() {
  const navigate = useNavigate();
  const [search, setSearch] = useSessionState("applicant-pool:search", "");
  const [projectFilter, setProjectFilter] = useSessionState("applicant-pool:projectFilter", "all");
  const [experienceFilter, setExperienceFilter] = useSessionState("applicant-pool:experienceFilter", "all");
  const [postingFilter, setPostingFilter] = useSessionState("applicant-pool:postingFilter", "all");
  const [locationFilter, setLocationFilter] = useSessionState("applicant-pool:locationFilter", "all");
  // Links from a project or site page arrive as ?project= / ?location= / ?posting= and set the filters; a manual
  // change afterwards clears them from the address so the two never disagree.
  const [urlParams, setUrlParams] = useSearchParams();
  const urlScope = SCOPE_PARAMS.map((k) => urlParams.get(k) ?? "").join("|");
  useEffect(() => {
    if (urlScope === "||") return;
    const [project, location, posting] = urlScope.split("|");
    setProjectFilter(project || "all"); setLocationFilter(location || "all"); setPostingFilter(posting || "all");
  }, [urlScope]); // eslint-disable-line react-hooks/exhaustive-deps
  const dropUrlScope = () => {
    if (urlScope === "||") return;
    const next = new URLSearchParams(urlParams);
    for (const k of SCOPE_PARAMS) next.delete(k);
    setUrlParams(next, { replace: true });
  };
  const chooseProject = (v: string) => { dropUrlScope(); setProjectFilter(v); setLocationFilter("all"); };
  const chooseLocation = (v: string) => { dropUrlScope(); setLocationFilter(v); };
  const choosePosting = (v: string) => { dropUrlScope(); setPostingFilter(v); };
  // Sites offered in the filter: the chosen project's, or just the linked site when no project is chosen.
  const { data: siteOptions = [] } = useQuery({
    queryKey: ["application-filter-sites", projectFilter, locationFilter],
    enabled: projectFilter !== "all" || locationFilter !== "all", staleTime: 60000,
    queryFn: async () => {
      let q = supabase.from("project_locations").select("id, name").order("name");
      q = projectFilter !== "all" ? q.eq("project_id", projectFilter) : q.eq("id", locationFilter);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
  const [showDetailDialog, setShowDetailDialog] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showEditPostingDialog, setShowEditPostingDialog] = useState(false);
  const [showEditTaskOrderDialog, setShowEditTaskOrderDialog] = useState(false);
  const [editingPosting, setEditingPosting] = useState<{ id: string; formTemplateId: string | null } | null>(null);
  const [editingTaskOrder, setEditingTaskOrder] = useState<TaskOrder | null>(null);
  const [selected, setSelected] = useTransientSelection<string[]>("applicant-pool:selection", []);
  const selectedIds = new Set(selected);
  const setSelectedIds = (next: Set<string> | ((prev: Set<string>) => Set<string>)) => setSelected(prev => [...(typeof next === "function" ? next(new Set(prev)) : next)]);
  const [activePostingsOpen, setActivePostingsOpen] = useState(false);
  // Find a posting by title, project, site name, site number or position; a search also shows closed postings.
  const [postingTerm, setPostingTerm] = useState("");
  const [bulkAssign, setBulkAssign] = useState<AssignPerson[] | null>(null);
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  
  // Approval type selection dialog state
  const [appToApprove, setAppToApprove] = useState<Application | null>(null);
  const [showTypeSelectionDialog, setShowTypeSelectionDialog] = useState(false);
  
  // Reverse approval dialog state
  const [appToReverse, setAppToReverse] = useState<Application | null>(null);
  const [showReverseDialog, setShowReverseDialog] = useState(false);

  // Posting the Invite candidates screen is open for
  const [invitePosting, setInvitePosting] = useState<any | null>(null);
  
  const { data: projects } = useProjects();
  // One tab, 50 people at a time: the database applies the tab, search and filters and returns the tab totals,
  // so the screen never downloads every application (about 10 MB before).
  const [tabState, setTabState] = useSessionState<AppTab>("applications-tab:applicant-pool", "new");
  const tab: AppTab = APP_TABS.some((t) => t.value === tabState) ? tabState : "new";
  const [pageSize, setPageSize] = useState(() => readPageSize(DESKTOP_SIZE_KEY, DESKTOP_DEFAULT_SIZE));
  const [pageNo, setPageNo] = useState(1);
  // Typing stays instant in the box; the list asks the server once typing pauses and keeps the previous rows meanwhile.
  const settledSearch = useDebouncedValue(search);
  const listQuery = useMemo(() => ({
    search: settledSearch,
    projectId: projectFilter === "all" ? undefined : projectFilter,
    locationId: locationFilter === "all" ? undefined : locationFilter,
    postingId: postingFilter === "all" ? undefined : postingFilter,
    experience: experienceFilter === "all" ? undefined : experienceFilter,
  }), [settledSearch, projectFilter, locationFilter, postingFilter, experienceFilter]);
  // Sort & filter: remembered per user on this device, applied by the database across every page and to the tab totals.
  const sortFilter = useApplicantSortFilter(locationFilter !== "all");
  const listOptions = sortFilter.options;
  const { data: tabCounts } = useApplicationTabCounts(listQuery, listOptions.filters);
  const tabTotal = tabCounts?.[tab];
  // A page past the end (the tab shrank after a decision) falls back to the last page once the total is known.
  const listPage = tabTotal === undefined ? pageNo : pageWindow(pageNo, pageSize, tabTotal).page;
  const page = useApplicationsPage(tab, listQuery, listPage, pageSize, listOptions);
  const { data: foldRows } = useApplicationFoldScope();
  const applications = page.data;
  const isLoading = page.isLoading;
  const foldScope = useMemo(() => {
    const seen = new Set((applications ?? []).map((a) => a.id));
    return [...(applications ?? []), ...(foldRows ?? []).filter((a) => !seen.has(a.id))];
  }, [applications, foldRows]);
  // Changing the tab, the search, a filter or the page size starts again at page 1.
  useEffect(() => { setPageNo(1); }, [tab, listQuery, pageSize, listOptions]);
  // Small photos for the page on screen, in one request (the full-size originals average over 1 MB each).
  const thumbIds = useMemo(() => (applications ?? []).filter((a) => a.applicants?.photo_url).map((a) => a.id), [applications]);
  const { data: photoUrls } = useApplicantThumbs(thumbIds);
  // Selection is an id; the record comes from the live list so the open dialog and the row always agree.
  const [selectedApp, setSelectedApp] = useSelectedRecord<Application>(applications);
  const { data: taskOrders } = useTaskOrders();
  const { data: jobPostings } = useJobPostings();
  const { data: watchdogAlerts } = useWatchdogPostingAlerts();
  const { data: formTemplates } = useApplicationFormTemplates();

  const createJobPosting = useCreateJobPosting();
  const updateJobPosting = useUpdateJobPosting();
  const { isAdmin, isManager } = useUserRole();
  /** Staff without an admin or manager role read this screen; decisions and new requests are hidden. */
  const canDecide = isAdmin || isManager;
  const approveApplicationWithType = useApproveApplicationWithType();
  const rejectApplication = useRejectApplication();
  const revokeApproval = useRevokeApproval();
  const reverseApproval = useReverseApprovalWithReason();
  const toggleContacted = useToggleApplicationContacted();

  // Handle toggle contacted
  const handleToggleContacted = (app: Application) => {
    const newContactedState = !app.contacted_at;
    toggleContacted.mutate(
      { applicationId: app.id, contacted: newContactedState },
      {
        onSuccess: () => {
          toast.success(newContactedState ? "Marked as contacted" : "Marked as not contacted");
        },
        onError: () => {
          toast.error("Failed to update contact status");
        },
      }
    );
  };

  // Handle approve click - opens type selection dialog
  const handleApproveClick = (app: Application) => {
    setAppToApprove(app);
    setShowTypeSelectionDialog(true);
  };

  // Handle type selection confirmation
  const handleApproveWithType = async (recordType: RecordType) => {
    if (!appToApprove) return;
    
    try {
      const result = await approveApplicationWithType.mutateAsync({
        applicationId: appToApprove.id,
        recordType,
        notes: "",
      });
      
      const typeLabels: Record<RecordType, string> = {
        personnel: "Personnel",
        vendor: "Vendor",
        customer: "Customer",
        personnel_vendor: "Personnel + Vendor",
      };
      
      // Check if an existing profile was linked instead of creating new
      const linkedPersonnel = (result as any)?.personnel?._linkedExisting;
      const linkedVendor = (result as any)?.vendor?._linkedExisting;
      
      if (linkedPersonnel || linkedVendor) {
        const name = appToApprove.applicants ? `${appToApprove.applicants.first_name} ${appToApprove.applicants.last_name}` : "Applicant";
        toast.info(`Profile already exists for ${name} — linked to existing record instead of creating a duplicate.`);
      }
      
      toast.success(`Application approved! Created as ${typeLabels[recordType]}.`);
    } catch (error) {
      if (!(error instanceof HireCancelledError)) toast.error("Failed to approve application");
    } finally {
      setShowTypeSelectionDialog(false);
      setAppToApprove(null);
    }
  };

  const shownPostings = useMemo(() => {
    const term = postingTerm.trim();
    const rows = jobPostings ?? [];
    return term ? [...rows.filter((p) => p.is_open), ...rows.filter((p) => !p.is_open)].filter((p) => postingMatches(p as any, term)) : rows.filter((p) => p.is_open);
  }, [jobPostings, postingTerm]);
  // A posting typed into the people search is offered instead of a silent "no results".
  const postingHints = useMemo(() => {
    const term = settledSearch.trim();
    return term.length >= 3 && !postingTerm.trim() ? (jobPostings ?? []).filter((p) => postingMatches(p as any, term)).slice(0, 4) : [];
  }, [jobPostings, settledSearch, postingTerm]);

  // Job postings that have applications, for the filter dropdown
  const postingsWithApplications = useMemo(() => {
    if (!jobPostings || !tabCounts) return [];
    const withApps = new Set(tabCounts.postings);
    return jobPostings.filter(p => withApps.has(p.id) || p.id === postingFilter);
  }, [jobPostings, tabCounts, postingFilter]);

  // Search, project, posting and experience are applied by the database; the table folds and tabs what it is given.
  const filteredApplications = applications;

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [search, projectFilter, experienceFilter, postingFilter]);

  const copyApplicationLink = (token: string) => {
    navigator.clipboard.writeText(buildApplyUrl(token, "direct"));
    toast.success("Application link copied to clipboard");
  };

  const copyShareLink = (token: string) => {
    navigator.clipboard.writeText(buildApplyShareUrl(token, "direct"));
    toast.success("Share link copied — previews show the job details");
  };

  // --- Abandoned applicant recovery SMS ---
  const [recoveryPostingId, setRecoveryPostingId] = useState<string | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoverySending, setRecoverySending] = useState(false);
  const [recoveryRecipients, setRecoveryRecipients] = useState<
    Array<{ first_name: string; phone_masked: string; email: string | null }>
  >([]);

  const handleTextUnfinished = async (postingId: string) => {
    setRecoveryLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-recovery-sms", {
        body: { job_posting_id: postingId, dry_run: true },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      const recipients = (data as any)?.recipients ?? [];
      if (!recipients.length) {
        toast.info("No unfinished applicants to text for this posting");
        return;
      }
      setRecoveryRecipients(recipients);
      setRecoveryPostingId(postingId);
    } catch (e: any) {
      toast.error(e?.message || "Failed to load unfinished applicants");
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleSendRecovery = async () => {
    if (!recoveryPostingId) return;
    setRecoverySending(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-recovery-sms", {
        body: { job_posting_id: recoveryPostingId, dry_run: false },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      const sent = (data as any)?.sent ?? 0;
      const failed = (data as any)?.failed ?? 0;
      toast.success(`Sent ${sent} text${sent === 1 ? "" : "s"}${failed ? `, ${failed} failed` : ""}`);
      setRecoveryPostingId(null);
      setRecoveryRecipients([]);
    } catch (e: any) {
      toast.error(e?.message || "Failed to send texts");
    } finally {
      setRecoverySending(false);
    }
  };




  const handleEditPosting = (posting: any) => {
    setEditingPosting({
      id: posting.id,
      formTemplateId: posting.form_template_id || "",
    });
    setShowEditPostingDialog(true);
  };

  const handleEditTaskOrder = (posting: any) => {
    const taskOrder = posting.project_task_orders;
    if (!taskOrder) return;
    setEditingTaskOrder(taskOrder);
    setShowEditTaskOrderDialog(true);
  };

  const handleSavePostingEdit = async () => {
    if (!editingPosting) return;
    try {
      await updateJobPosting.mutateAsync({
        id: editingPosting.id,
        formTemplateId: editingPosting.formTemplateId || null,
      });
      toast.success("Job posting updated");
      setShowEditPostingDialog(false);
      setEditingPosting(null);
    } catch (error) {
      toast.error("Failed to update job posting");
    }
  };

  return (
    <div className="container mx-auto py-6 px-4 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Job Postings</h1>
          <p className="text-muted-foreground">Review and manage job applications</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="flex-1 sm:flex-none h-10" onClick={() => navigate("/staffing/map")}>
            <MapPin className="h-4 w-4 mr-2" />
            <span className="hidden sm:inline">Map View</span>
            <span className="sm:hidden">Map</span>
          </Button>
          <Button variant="outline" className="flex-1 sm:flex-none h-10" onClick={() => navigate("/staffing/form-templates")}>
            <FileText className="h-4 w-4 mr-2" />
            <span className="hidden sm:inline">Form Templates</span>
            <span className="sm:hidden">Forms</span>
          </Button>
          {canDecide && <Button className="flex-1 sm:flex-none h-10" onClick={() => setShowCreateDialog(true)}>
            <Plus className="h-4 w-4 mr-2" />
            <span className="hidden sm:inline">New staffing request</span>
            <span className="sm:hidden">New</span>
          </Button>}
        </div>
      </div>

      {canDecide && <NeedsSiteList />}
      <CompanyRecruitingMetricsCard />
      <StaleApplicationsCard />

      {/* Active Postings - Collapsible */}
      {jobPostings && jobPostings.length > 0 && (
        <Card id="job-postings-card" className="scroll-mt-20">
          <CardHeader 
            className="cursor-pointer select-none"
            onClick={() => setActivePostingsOpen(!activePostingsOpen)}
          >
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg">Active Job Postings</CardTitle>
                <CardDescription>Share these links to collect applications</CardDescription>
              </div>
              <ChevronDown 
                className={`h-5 w-5 text-muted-foreground transition-transform ${
                  activePostingsOpen ? "rotate-180" : ""
                }`} 
              />
            </div>
          </CardHeader>
          <div className="px-6 pb-4">
            <div className="relative max-w-xl">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input type="search" aria-label="Find a posting" placeholder="Find a posting: title, project, site name or site number" value={postingTerm} onChange={(e) => setPostingTerm(e.target.value)} className="pl-10" />
            </div>
          </div>
          {(activePostingsOpen || !!postingTerm.trim()) && (
            <CardContent>
              <div className="space-y-2">
                {shownPostings.length === 0 && <p className="text-sm text-muted-foreground">{postingTerm.trim() ? `No posting matches “${postingTerm.trim()}”. Try part of the title, the site name or the site number.` : "No open postings."}</p>}
                {shownPostings.map((posting) => (
                  <div
                    key={posting.id}
                    className="p-3 rounded-lg border bg-muted/30 cursor-pointer hover:bg-muted/50 transition-colors flex flex-col gap-3"
                    onClick={() => navigate(`/staffing/applications/posting/${posting.id}`)}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{posting.project_task_orders?.title}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm text-muted-foreground truncate">
                          {postingPlace(posting as any)}
                        </p>
                        {!posting.is_open && <Badge variant="outline" className="text-xs shrink-0 whitespace-nowrap">Closed</Badge>}
                        {posting.form_template_id && (
                          <Badge variant="outline" className="text-xs shrink-0 whitespace-nowrap">
                            {formTemplates?.find(t => t.id === posting.form_template_id)?.name || "Custom Form"}
                          </Badge>
                        )}
                        <QuickApplyStats postingId={posting.id} />
                        {((posting.project_task_orders as any)?.task_order_positions ?? []).length === 0 && (
                          <Badge variant="outline" className="text-xs shrink-0 whitespace-nowrap border-amber-500/60 text-amber-600 dark:text-amber-400" title="Applicants can't pick a role, and the public page shows no openings or pay. Add positions in the posting.">
                            No positions
                          </Badge>
                        )}
                        {(watchdogAlerts?.[posting.id] ?? 0) > 0 && (
                          <Link
                            to="/settings?tab=watchdog"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Badge variant="destructive" className="text-xs shrink-0 gap-1 whitespace-nowrap">
                              <ShieldAlert className="h-3 w-3" />
                              {watchdogAlerts[posting.id]} issue
                              {watchdogAlerts[posting.id] > 1 ? "s" : ""}
                            </Badge>
                          </Link>
                        )}
                      </div>
                      {posting.project_task_orders && (
                        <TaskOrderFacts
                          className="mt-2"
                          taskOrder={posting.project_task_orders as any}
                        />
                      )}
                    </div>
                    <div 
                      className="flex flex-wrap items-center gap-2 pt-3 border-t border-border/50 justify-start"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 w-9 p-0"
                        onClick={() => navigate(`/staffing/applications/posting/${posting.id}`)}
                        title="View all entries"
                      >
                        <TableIcon className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 px-2 text-xs sm:px-3 sm:text-sm"
                        onClick={() => handleEditTaskOrder(posting)}
                        title="Edit the posting: details, schedule and positions"
                      >
                        <Settings className="h-4 w-4 mr-1" />
                        Edit posting
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 w-9 p-0"
                        onClick={() => handleEditPosting(posting)}
                        title="Edit form template"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
{canDecide && <Button
                        variant="outline"
                        size="sm"
                        className="h-9 px-2 text-xs sm:px-3 sm:text-sm"
                        onClick={() => setInvitePosting(posting)}
                        title="Invite past workers, bench and applicants to this posting"
                        data-testid="open-invite-candidates"
                      >
                        <Send className="h-4 w-4 sm:mr-1" />
                        <span className="hidden sm:inline">Invite candidates</span>
                        <span className="sm:hidden ml-1">Invite</span>
                      </Button>}
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 px-2 text-xs sm:px-3 sm:text-sm"
                        disabled={recoveryLoading}
                        onClick={() => handleTextUnfinished(posting.id)}
                        title="Text applicants who started but never submitted"
                      >
                        <MessageSquare className="h-4 w-4 sm:mr-1" />
                        <span className="hidden sm:inline">Text unfinished</span>
                        <span className="sm:hidden ml-1">Unfinished</span>
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 px-2 text-xs sm:px-3 sm:text-sm"
                        onClick={() => copyApplicationLink(posting.public_token)}
                      >
                        <Copy className="h-4 w-4 sm:mr-1" />
                        <span className="hidden sm:inline">Copy Link</span>
                        <span className="sm:hidden ml-1">Copy</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 px-2 text-xs sm:px-3 sm:text-sm"
                        onClick={() => copyShareLink(posting.public_token)}
                        title="Copy share link (with preview) — shows job details when texted or posted"
                      >
                        <Copy className="h-4 w-4 sm:mr-1" />
                        <span className="hidden sm:inline">Copy Share Link</span>
                        <span className="sm:hidden ml-1">Share</span>
                      </Button>
                      <CopyLinkForMenu token={posting.public_token} className="h-9 px-2 text-xs sm:px-3 sm:text-sm" />

                      <InviteFunnelBadge jobPostingId={posting.id} />
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 px-2 text-xs sm:px-3 sm:text-sm"
                        onClick={() => navigate(`/workforce?posting=${posting.id}`)}
                        title="Find candidates in the workforce pool"
                      >
                        <Users className="h-4 w-4 sm:mr-1" />
                        <span className="hidden sm:inline">Find candidates</span>
                        <span className="sm:hidden ml-1">Candidates</span>
                      </Button>

                      <div className="ml-auto flex items-center gap-2">
                        {posting.project_task_orders?.project_id && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-9 px-2 text-xs sm:px-3 sm:text-sm"
                            onClick={() =>
                              navigate(
                                `/projects/${posting.project_task_orders!.project_id}?tab=people`
                              )
                            }
                            title="Open project"
                          >
                            <span className="hidden sm:inline">Open project</span>
                            <span className="sm:hidden">Project</span>
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-9 w-9 p-0"
                          onClick={() => window.open(`/apply/${posting.public_token}`, "_blank")}
                          title="Open form in new tab"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name, email, or phone..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <Select value={projectFilter} onValueChange={chooseProject}>
              <SelectTrigger className="w-full sm:w-[200px]" aria-label="Project filter">
                <SelectValue placeholder="All Projects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Projects</SelectItem>
                {projects?.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={locationFilter} onValueChange={chooseLocation} disabled={!siteOptions.length}>
              <SelectTrigger className="w-full sm:w-[200px]" aria-label="Location filter">
                <SelectValue placeholder="All Locations" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{projectFilter === "all" && locationFilter === "all" ? "All Locations (pick a project)" : "All Locations"}</SelectItem>
                {siteOptions.map((site) => (
                  <SelectItem key={site.id} value={site.id}>{site.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={postingFilter} onValueChange={choosePosting}>
              <SelectTrigger className="w-full sm:w-[280px]" aria-label="Posting filter">
                <SelectValue placeholder="All Job Postings" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Job Postings</SelectItem>
                {postingsWithApplications.map((posting) => (
                  <SelectItem key={posting.id} value={posting.id}>
                    {posting.project_task_orders?.title} — {posting.project_task_orders?.projects?.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          <SortFilterChips chips={sortFilter.chips} prefs={sortFilter.prefs} onChange={sortFilter.update} onReset={sortFilter.reset} />

          {postingHints.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="posting-hints">
              <span className="text-muted-foreground">Looking for a posting?</span>
              {postingHints.map((p) => (
                <Button key={p.id} variant="outline" size="sm" className="h-auto min-h-8 whitespace-normal text-left" onClick={() => { setPostingTerm(search.trim()); document.getElementById("job-postings-card")?.scrollIntoView({ block: "start" }); }}>
                  {p.project_task_orders?.title} — {postingPlace(p as any)}
                </Button>
              ))}
            </div>
          )}

          {/* Experience Filter */}
          <div className="flex flex-wrap gap-2">
            <span className="text-sm text-muted-foreground mr-2 self-center">Experience:</span>
            {EXPERIENCE_OPTIONS.map((option) => (
              <Badge
                key={option.key}
                variant={experienceFilter === option.key ? "default" : "outline"}
                className="cursor-pointer hover:bg-primary/80 transition-colors"
                onClick={() => setExperienceFilter(option.key)}
              >
                {option.label}
                {experienceFilter === option.key && <Check className="h-3 w-3 ml-1" />}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Bulk Actions Bar */}
      {selectedIds.size > 0 && (
        <Card className="md:hidden border-primary/50 bg-primary/5">
          <CardContent className="py-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                {selectedIds.size} application(s) selected
              </span>
              <div className="flex gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4 mr-2" />
                      Export
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => {
                        const selected = (filteredApplications || []).filter(
                          (app) => selectedIds.has(app.id)
                        );
                        try {
                          exportApplicationsToCSV(selected);
                          toast.success("Exported to CSV");
                        } catch (e) {
                          toast.error("Failed to export");
                        }
                      }}
                    >
                      <FileText className="h-4 w-4 mr-2" />
                      Export as CSV
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={async () => {
                        const selected = (filteredApplications || []).filter(
                          (app) => selectedIds.has(app.id)
                        );
                        try {
                          toast.info("Generating Excel with images...");
                          await exportApplicationsToExcel(selected, formTemplates || []);
                          toast.success("Exported to Excel");
                        } catch (e) {
                          toast.error("Failed to export");
                        }
                      }}
                    >
                      <FileSpreadsheet className="h-4 w-4 mr-2" />
                      Export as Excel
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={async () => {
                        const selected = (filteredApplications || []).filter(
                          (app) => selectedIds.has(app.id)
                        );
                        try {
                          await exportApplicationsToPDF(selected);
                          toast.success("Exported to PDF");
                        } catch (e) {
                          toast.error("Failed to export");
                        }
                      }}
                    >
                      <File className="h-4 w-4 mr-2" />
                      Export as PDF
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedIds(new Set())}
                >
                  Clear Selection
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Applications Table */}
      <Card>
        <CardContent className="p-0">
          <ApplicationsTable
            applications={filteredApplications ?? []}
            statusTabs="applicant-pool"
            foldScope={foldScope}
            photoUrls={photoUrls}
            server={{ tab, onTabChange: setTabState, counts: tabCounts, total: tabTotal ?? applications?.length ?? 0, page: listPage, pageSize, onPage: setPageNo, onPageSize: (n) => { savePageSize(DESKTOP_SIZE_KEY, n); setPageSize(n); }, loadingMore: page.isFetching && page.isPlaceholderData, keepOrder: listOptions.sort !== "newest" }}
            toolbarStart={<SortFilterControl prefs={sortFilter.prefs} onChange={sortFilter.update} onReset={sortFilter.reset} count={sortFilter.chips.length} states={tabCounts?.states ?? []} siteSelected={locationFilter !== "all"} />}
        isLoading={isLoading}
        selectable
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        bulkActions={(rows) => <>{canDecide && <Button size="sm" variant="outline" onClick={() => setBulkAssign(rows.map((r) => ({ applicationId: r.id, name: [r.applicants?.first_name, r.applicants?.last_name].filter(Boolean).join(" ") || "Applicant" })))}><MapPin className="h-3.5 w-3.5 mr-1" />Assign to site</Button>}<Button size="sm" variant="outline" onClick={() => exportApplicationsToPDF(rows)}><File className="h-3.5 w-3.5 mr-1" />Selected PDF</Button></>}
        onViewApplication={(app) => {
          setSelectedApp(app);
          setShowDetailDialog(true);
        }}
        onApprove={handleApproveClick}
        onReject={(app) => {
          rejectApplication.mutateAsync({
            applicationId: app.id,
            notes: "",
          }).then(() => {
            toast.success("Application rejected");
          }).catch(() => {
            toast.error("Failed to reject application");
          });
        }}
        onRevokeApproval={(app) => {
          revokeApproval.mutateAsync({
            applicationId: app.id,
          }).then(() => {
            toast.success("Approval revoked. Applicant can now reapply.");
          }).catch(() => {
            toast.error("Failed to revoke approval");
          });
        }}
        onReverseApproval={(app) => {
          setAppToReverse(app);
          setShowReverseDialog(true);
        }}
        onToggleContacted={handleToggleContacted}
          />

        </CardContent>
      </Card>

      {/* Approval Type Selection Dialog */}
      <ApprovalTypeSelectionDialog
        open={showTypeSelectionDialog}
        onOpenChange={(open) => {
          setShowTypeSelectionDialog(open);
          if (!open) setAppToApprove(null);
        }}
        onConfirm={handleApproveWithType}
        isLoading={approveApplicationWithType.isPending}
        applicantName={appToApprove ? `${appToApprove.applicants?.first_name || ''} ${appToApprove.applicants?.last_name || ''}` : ''}
      />

      {/* Reverse Approval Dialog */}
      <ReverseApprovalDialog
        open={showReverseDialog}
        onOpenChange={(open) => {
          setShowReverseDialog(open);
          if (!open) setAppToReverse(null);
        }}
        onConfirm={async (reason) => {
          if (!appToReverse) return;
          try {
            await reverseApproval.mutateAsync({
              applicationId: appToReverse.id,
              reason,
            });
            toast.success("Approval reversed. Application is now back to submitted status.");
            setShowReverseDialog(false);
            setAppToReverse(null);
          } catch (error) {
            toast.error("Failed to reverse approval");
          }
        }}
        registrantName={appToReverse ? `${appToReverse.applicants?.first_name || ''} ${appToReverse.applicants?.last_name || ''}` : ''}
        hasPersonnelRecord={true}
        hasVendorRecord={true}
        hasCustomerRecord={false}
        isLoading={reverseApproval.isPending}
      />

      {bulkAssign && bulkAssign.length > 0 && canDecide && <AssignToSiteDialog open applicationId={bulkAssign[0].applicationId} name={bulkAssign[0].name} others={bulkAssign.slice(1)} onOpenChange={(v) => { if (!v) setBulkAssign(null); }} />}
      {/* Application Detail Dialog */}
      <ApplicationDetailDialog
        open={showDetailDialog}
        onOpenChange={setShowDetailDialog}
        application={selectedApp}
      />

      {/* One screen for every kind of invite (past workers, bench, applicants) */}
      <InviteCandidatesDialog open={!!invitePosting} onOpenChange={(open) => !open && setInvitePosting(null)} postingId={invitePosting?.id ?? null} />

      {/* Edit Job Posting Dialog */}
      <Dialog open={showEditPostingDialog} onOpenChange={setShowEditPostingDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Job Posting</DialogTitle>
            <DialogDescription>
              Change the form template for this job posting
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Application Form Template</Label>
              <Select
                value={editingPosting?.formTemplateId || "none"}
                onValueChange={(v) => setEditingPosting(prev => prev ? { ...prev, formTemplateId: v === "none" ? null : v } : null)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="No custom form (basic fields only)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No custom form (basic fields only)</SelectItem>
                  {formTemplates?.filter(t => t.is_active).map((template) => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name} ({template.fields.length} fields)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                Changes will apply to new applications only
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditPostingDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSavePostingEdit} disabled={updateJobPosting.isPending}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Task Order Wizard */}
      <TaskOrderWizard
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        mode="create"
      />

      {/* Edit Task Order Wizard */}
      <TaskOrderWizard
        open={showEditTaskOrderDialog}
        onOpenChange={(open) => {
          setShowEditTaskOrderDialog(open);
          if (!open) setEditingTaskOrder(null);
        }}
        mode="edit"
        taskOrder={editingTaskOrder}
      />

      {/* Recovery SMS confirmation */}
      <Dialog
        open={!!recoveryPostingId}
        onOpenChange={(open) => {
          if (!open) {
            setRecoveryPostingId(null);
            setRecoveryRecipients([]);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Text unfinished applicants</DialogTitle>
            <DialogDescription>
              {recoveryRecipients.length} recipient
              {recoveryRecipients.length === 1 ? "" : "s"} will get a bilingual text with the
              apply link. Each person is only texted once.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 overflow-y-auto space-y-1">
            {recoveryRecipients.map((r, i) => (
              <div
                key={`${r.phone_masked}-${i}`}
                className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
              >
                <span className="font-medium">{r.first_name}</span>
                <span className="text-muted-foreground">{r.phone_masked}</span>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRecoveryPostingId(null);
                setRecoveryRecipients([]);
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleSendRecovery} disabled={recoverySending}>
              Send {recoveryRecipients.length} texts
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
