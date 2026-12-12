import { toast } from "sonner";
import { FOLLOW_UP_FILTERS, daysSince, followUpOf, type FollowUpKind } from "@/lib/applicationFollowUp";
import { useCreateWorkerForApproved, useHiredApplicantIds, useRemindNeedsInfo } from "@/integrations/supabase/hooks/useStaffingApplications";
import { HireCancelledError } from "@/lib/hireMatch";
import { ApplicantTagBadges, ApplicantNoteLine } from "@/components/staffing/ApplicantMetaInline";
import { useApplicantCertSummary } from "@/hooks/useApplicantCertSummary";
import { useMemo, useState } from "react";
import { useSessionState } from "@/hooks/useSessionState";
import { APP_TABS, ONBOARDING_LABEL, alsoAppliedLabel, awaitsDecision, foldUnderApproved, tabCounts, tabOf, type AppTab, type OnboardingStage } from "@/lib/applicationTabs";
import { useOnboardingProgress } from "@/integrations/supabase/hooks/useOnboardingProgress";
import { BulkDecisionButtons } from "./BulkDecisionButtons";
import { useApplicantDuplicates } from '@/hooks/useApplicantDuplicates';
import { useUserRole } from '@/hooks/useUserRole';
import { ApplicantMergeDialog, type MergeCandidate } from './ApplicantMergeDialog';
import { SubmittedTime, RecruitingStateFilter } from './RecruitingControls';
import { recruitingState, submissionTime, canMergeApplicants } from '@/lib/recruiting';
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SecureAvatar } from "@/components/ui/secure-avatar";
import { ApplicantAvatar } from "@/components/staffing/ApplicantAvatar";
import { PageSizeBar } from "@/components/staffing/PageSizeBar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Eye, CheckCircle, XCircle, User, Trash2, Undo2, Circle, CheckCircle2 } from "lucide-react";
import { StatusPill, EnhancedDataTable, EnhancedColumn } from "@/components/shared/EnhancedDataTable";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileApplicationCard } from "./MobileApplicationCard";
import { ApplicantStarButton } from "./ApplicantStarButton";
import { sortStarredFirst } from "@/lib/applicantStar";
import type { Application } from "@/integrations/supabase/hooks/useStaffingApplications";
import { useApplicationFormTemplates, FormField } from "@/integrations/supabase/hooks/useApplicationFormTemplates";
import { cn } from "@/lib/utils";
import { formatApplicantLocation } from "@/lib/applicantLocation";
import { useApplicantLocations } from "@/hooks/useZipLookup";
import { ScoreChip } from "./ScoreChip";
import { TRIAGE_FILTERS, matchesAllTriage, type TriageFilterKey } from "@/lib/applicationScore";

const statusColors: Record<string, string> = {
  submitted: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  reviewing: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
  approved: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  rejected: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
};

// Helper to extract profile picture from application answers using field type info
function getProfilePicture(
  answers: Record<string, unknown> | null | undefined,
  fieldTypeMap: Record<string, { label: string; type: string }>
): string | null {
  if (!answers) return null;
  
  // First pass: look for file type fields with images (excludes signatures)
  for (const [fieldId, value] of Object.entries(answers)) {
    const fieldInfo = fieldTypeMap[fieldId];
    if (
      fieldInfo?.type === "file" &&
      typeof value === "string" &&
      (value.startsWith("data:image") || value.startsWith("http"))
    ) {
      return value;
    }
  }

  // Fallback: if no field metadata, look for first image that's not from a signature field
  for (const [fieldId, value] of Object.entries(answers)) {
    const fieldInfo = fieldTypeMap[fieldId];
    // Skip if we know it's a signature
    if (fieldInfo?.type === "signature") continue;

    if (
      typeof value === "string" &&
      (value.startsWith("data:image") || value.startsWith("http"))
    ) {
      return value;
    }
  }
  
  return null;
}

interface ApplicationsTableProps {
  applications: Application[];
  isLoading: boolean;
  onViewApplication: (app: Application) => void;
  onApprove: (app: Application) => void;
  onReject: (app: Application) => void;
  onRevokeApproval?: (app: Application) => void;
  onReverseApproval?: (app: Application) => void;
  onToggleContacted?: (app: Application) => void;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  bulkActions?: (rows: Application[], clear: () => void) => React.ReactNode;
  extraColumns?: EnhancedColumn<Application>[];
  /** Shortlist mode: opens sorted by score (date sort stays available) and shows the triage filter chips. */
  triage?: boolean;
  /** Status tabs with live counts (New · Needs info · Approved · Not selected); the value is the key the chosen tab is remembered under. */
  statusTabs?: string;
  /** Every application the page loaded, before its own filters: decides who is already approved, so a page filter cannot put them back in New. */
  foldScope?: Application[];
  /** Server paging: the page owns the tab, the database supplies the tab totals, and `applications` holds only the rows loaded so far. */
  server?: { tab: AppTab; onTabChange: (tab: AppTab) => void; counts?: Record<AppTab, number>; total: number; page: number; pageSize: number; onPage: (page: number) => void; onPageSize: (size: number) => void; loadingMore: boolean; /** Rows arrive in the order chosen in Sort & filter; the table keeps it. */ keepOrder?: boolean };
  /** Shown first in the grid toolbar, next to the status tabs (the Sort & filter button). */
  toolbarStart?: React.ReactNode;
  /** Small signed photos for the rows on screen, keyed by application id (one batched request made by the page). */
  photoUrls?: Record<string, string>;
}

const ONBOARDING_TONE: Record<OnboardingStage, string> = {
  complete: "border-green-600/50 text-green-700 dark:text-green-400",
  in_progress: "border-blue-500/50 text-blue-700 dark:text-blue-400",
  sent: "border-amber-500/60 text-amber-700 dark:text-amber-400",
  not_sent: "border-border text-muted-foreground",
  revoked: "border-destructive/50 text-destructive",
};
const NO_FOLD = { hidden: new Set<string>(), alsoApplied: new Map<string, Application[]>() };

const MOBILE_PAGE = 30;

export function ApplicationsTable({
  applications: rawApplications,
  isLoading,
  onViewApplication,
  onApprove,
  onReject,
  onRevokeApproval,
  onReverseApproval,
  onToggleContacted,
  selectable = false,
  selectedIds,
  onSelectionChange,
  bulkActions,
  extraColumns = [],
  triage = false,
  statusTabs,
  foldScope,
  server,
  toolbarStart,
  photoUrls,
}: ApplicationsTableProps) {
  const [tabState, setTabState] = useSessionState<AppTab>(`applications-tab:${statusTabs ?? "off"}`, "new");
  const tab: AppTab = server ? server.tab : APP_TABS.some(t => t.value === tabState) ? tabState : "new";
  const [unfinishedOnly, setUnfinishedOnly] = useState(false);
  const { data: onboarding } = useOnboardingProgress(!!statusTabs);
  const fold = useMemo(() => statusTabs ? foldUnderApproved(foldScope ?? rawApplications) : NO_FOLD, [statusTabs, foldScope, rawApplications]);
  const stageOf = (app: Application): OnboardingStage | null => app.status === "approved" ? onboarding?.get(app.applicant_id) ?? null : null;
  const onboardingChip = (app: Application) => { const st = stageOf(app); return st ? <Badge variant="outline" className={cn("whitespace-nowrap", ONBOARDING_TONE[st])}>{ONBOARDING_LABEL[st]}</Badge> : null; };
  const alsoApplied = (app: Application) => {
    const more = fold.alsoApplied.get(app.id);
    if (!more?.length) return null;
    const text = more.map(o => alsoAppliedLabel(app, o) + (o.job_posting_id !== app.job_posting_id && o.job_postings?.project_task_orders?.title ? ` (${o.job_postings.project_task_orders.title})` : "")).join(" · ");
    return <span className="block truncate text-xs text-muted-foreground" title={`${text}. Kept here instead of the New tab because this person is already approved.`}>{text}</span>;
  };
  const [stateFilter, setStateFilter] = useState('all');
  const [triageKeys, setTriageKeys] = useState<Set<TriageFilterKey>>(new Set());
  const [mobileSort, setMobileSort] = useState<'score' | 'latest'>(triage ? 'score' : 'latest');
  // Phones draw the list in steps: every card at once (1,000+) froze the screen on each change.
  const [mobileShown, setMobileShown] = useState(MOBILE_PAGE);
  const toggleTriage = (k: TriageFilterKey) => setTriageKeys(prev => { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next; });
  const triageChips = triage ? <div className="flex flex-wrap gap-1.5" role="group" aria-label="Shortlist filters">{TRIAGE_FILTERS.map(f => <Button key={f.key} size="sm" variant={triageKeys.has(f.key) ? 'secondary' : 'outline'} className="h-8 rounded-full" aria-pressed={triageKeys.has(f.key)} onClick={() => toggleTriage(f.key)}>{f.label}</Button>)}</div> : null;
  // Follow-up: approved with no worker record, or waiting on the applicant for over a week.
  const [followKeys, setFollowKeys] = useState<Set<FollowUpKind>>(new Set());
  const { data: hiredApplicantIds } = useHiredApplicantIds();
  const createWorker = useCreateWorkerForApproved();
  const remind = useRemindNeedsInfo();
  const followCounts = useMemo(() => {
    const counts: Record<FollowUpKind, number> = { not_hired: 0, needs_info_stale: 0 };
    for (const a of rawApplications) { const k = followUpOf(a, hiredApplicantIds); if (k && a.applicants?.status !== 'archived') counts[k] += 1; }
    return counts;
  }, [rawApplications, hiredApplicantIds]);
  const followFilters = FOLLOW_UP_FILTERS.filter(f => (followCounts[f.key] > 0 || followKeys.has(f.key)) && (!statusTabs || (f.key === 'not_hired' ? tab === 'approved' : tab === 'needs_info')));
  const followChips = () => followFilters.length > 0 ? <div className="flex flex-wrap gap-1.5" role="group" aria-label="Follow-up filters">{followFilters.map(f => <Button key={f.key} size="sm" variant={followKeys.has(f.key) ? 'secondary' : 'outline'} className="h-8 rounded-full" aria-pressed={followKeys.has(f.key)} onClick={() => setFollowKeys(prev => { const next = new Set(prev); if (next.has(f.key)) next.delete(f.key); else next.add(f.key); return next; })}>{f.label} ({followCounts[f.key]})</Button>)}</div> : null;
  const followUpCell = (app: Application, canAct: boolean) => {
    const kind = followUpOf(app, hiredApplicantIds);
    if (!kind) return null;
    const name = app.applicants?.first_name ?? 'applicant';
    if (kind === 'not_hired') return (
      <span className="inline-flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
        <Badge variant="outline" className="border-amber-500/60 text-amber-600 dark:text-amber-400 whitespace-nowrap">Approved, not hired</Badge>
        {canAct && <Button size="sm" variant="outline" className="h-7" disabled={createWorker.isPending} onClick={() => createWorker.mutate({ applicationId: app.id }, {
          onSuccess: r => toast.success(r.alreadyThere ? `${name} already has a worker record` : r.linked ? `${name} linked to the existing worker` : r.emailed ? `Worker created for ${name}; onboarding link emailed` : `Worker created for ${name}. No onboarding email was sent — share the link from their profile.`),
          onError: e => { if (!(e instanceof HireCancelledError)) toast.error(e instanceof Error ? e.message : 'Could not create the worker'); },
        })}>Create worker</Button>}
      </span>
    );
    return (
      <span className="inline-flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
        <Badge variant="outline" className="whitespace-nowrap">Needs info · {daysSince(app.updated_at)}d</Badge>
        {canAct && <Button size="sm" variant="outline" className="h-7" disabled={remind.isPending} onClick={() => remind.mutate(app, {
          onSuccess: () => toast.success(`Reminder emailed to ${name}`),
          onError: e => toast.error(e instanceof Error ? e.message : 'The reminder could not be sent'),
        })}>Remind</Button>}
      </span>
    );
  };
  const [mergePair, setMergePair] = useState<MergeCandidate[] | null>(null);
  const { groupsFor } = useApplicantDuplicates();
  const { isAdmin, isManager } = useUserRole();
  /** Approve, reject and reverse are for admins and managers; staff see the list read-only. */
  const canDecide = isAdmin || isManager;
  const [localSelected, setLocalSelected] = useState<Set<string>>(new Set());
  const selection = selectedIds ?? localSelected;
  const setSelection = onSelectionChange ?? setLocalSelected;
  const keepOrder = !!server?.keepOrder;
  const beforeTabs = useMemo(() => rawApplications.filter(a => !fold.hidden.has(a.id) && a.applicants?.status !== 'archived' && (stateFilter === 'all' || (recruitingState(a.applicants?.state,a.answers)||'unknown') === stateFilter) && (!triage || matchesAllTriage(a, triageKeys)) && [...followKeys].every(k => followUpOf(a, hiredApplicantIds) === k)).slice().sort((a,b)=> keepOrder ? 0 : mobileSort === 'score' ? ((b.score ?? -1) - (a.score ?? -1)) || submissionTime(b).localeCompare(submissionTime(a)) : submissionTime(b).localeCompare(submissionTime(a))), [rawApplications,fold,stateFilter,triage,triageKeys,followKeys,hiredApplicantIds,mobileSort,keepOrder]);
  const counts = useMemo(() => tabCounts(beforeTabs), [beforeTabs]);
  const inTab = useMemo(() => statusTabs ? beforeTabs.filter(a => tabOf(a.status) === tab) : beforeTabs, [beforeTabs, statusTabs, tab]);
  const unfinishedCount = useMemo(() => statusTabs && tab === 'approved' ? inTab.filter(a => onboarding?.get(a.applicant_id) !== 'complete').length : 0, [inTab, statusTabs, tab, onboarding]);
  const applications = useMemo(() => statusTabs && tab === 'approved' && unfinishedOnly ? inTab.filter(a => onboarding?.get(a.applicant_id) !== 'complete') : inTab, [inTab, statusTabs, tab, unfinishedOnly, onboarding]);
  const changeTab = (next: string) => { if (server) server.onTabChange(next as AppTab); else setTabState(next as AppTab); setFollowKeys(new Set()); setSelection(new Set()); setMobileShown(MOBILE_PAGE); };
  const tabFilters = statusTabs ? APP_TABS.map(t => ({ ...t, count: server?.counts ? server.counts[t.value] : counts[t.value] })) : undefined;
  const unfinishedChip = statusTabs && tab === 'approved' ? <Button size="sm" variant={unfinishedOnly ? 'secondary' : 'outline'} className="h-8 rounded-full" aria-pressed={unfinishedOnly} onClick={() => setUnfinishedOnly(v => !v)}>Onboarding not finished ({unfinishedCount})</Button> : null;
  const decisionButtons = (rows: Application[], clear: () => void) => statusTabs && (isAdmin || isManager) ? <BulkDecisionButtons rows={rows} clear={clear} /> : null;
  const isMobile = useIsMobile();
  const certSummary = useApplicantCertSummary(applications.map((a) => a.applicant_id));
  const resolveLocation = useApplicantLocations(applications.map((app) => app.applicants));
  const { data: formTemplates } = useApplicationFormTemplates();

  // Build a map of form template id -> field type map for quick lookup
  const templateFieldMaps = useMemo(() => {
    const maps: Record<string, Record<string, { label: string; type: string }>> = {};
    if (formTemplates) {
      formTemplates.forEach((template) => {
        const fieldMap: Record<string, { label: string; type: string }> = {};
        template.fields?.forEach((field: FormField) => {
          fieldMap[field.id] = { label: field.label, type: field.type };
        });
        maps[template.id] = fieldMap;
      });
    }
    return maps;
  }, [formTemplates]);

  // Helper to get field type map for an application
  const getFieldTypeMap = (app: Application): Record<string, { label: string; type: string }> => {
    const templateId = app.job_postings?.form_template_id;
    return templateId ? templateFieldMaps[templateId] || {} : {};
  };

  const columns: EnhancedColumn<Application>[] = [
    {
      key: "action",
      header: "",
      sortable: false,
      filterable: false,
      render: (app: Application) => (
        <div className="flex items-center gap-1">
          <ApplicantStarButton
            applicantId={app.applicant_id}
            starredAt={(app.applicants as any)?.starred_at}
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onClick={(e) => {
              e.stopPropagation();
              onViewApplication(app);
            }}
          >
            <Eye className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
    {
      key: "applicant",
      frozen: true,
      header: "Applicant",
      sortable: true,
      filterable: true,
      getValue: (app) => `${app.applicants?.first_name || ""} ${app.applicants?.last_name || ""}`,
      render: (app: Application) => {
          const fieldTypeMap = getFieldTypeMap(app);
          const profilePic = app.applicants?.photo_url || getProfilePicture(app.answers as Record<string, unknown>, fieldTypeMap);
        return (
          <div className="flex items-center gap-3">
            {photoUrls && app.applicants?.photo_url ? (
              <ApplicantAvatar name={`${app.applicants?.first_name ?? ""} ${app.applicants?.last_name ?? ""}`} url={photoUrls[app.id]} className="h-9 w-9" />
            ) : (
              <SecureAvatar
                bucket="application-files"
                photoUrl={profilePic}
                className="h-9 w-9"
                fallback={<User className="h-4 w-4" />}
                alt="Profile"
              />
            )}
            <span className="min-w-0 truncate font-medium" title={`${app.applicants?.first_name ?? ""} ${app.applicants?.last_name ?? ""}`}>{app.applicants?.first_name} {app.applicants?.last_name}</span>
          </div>
        );
      },
    },
    {key:"score",header:"Score",width:90,sortable:true,filterable:false,getValue:app => app.score ?? -1,render:app => <ScoreChip application={app}/>},
    {key:"flags",header:"Flags",width:240,sortable:false,getValue:app => [...(app.applicants?.role_tags ?? []), ...(certSummary[app.applicant_id]?.types ?? [])].join(", "),render:app => <ApplicantTagBadges applicant={app.applicants} certs={certSummary[app.applicant_id]} className="flex-nowrap"/>},
    {key:"notes",header:"Notes",width:220,getValue:app => app.applicants?.staff_notes ?? "",render:app => <span className="block truncate text-muted-foreground" title={app.applicants?.staff_notes ?? undefined}>{app.applicants?.staff_notes || "—"}</span>},
    {key:'state',header:'State',width:100,sortable:true,filterable:true,getValue:app=>recruitingState(app.applicants?.state,app.answers)},
    {key:'followup',header:'Follow-up',width:270,sortable:true,getValue:app=>{const k=followUpOf(app,hiredApplicantIds);return k==='not_hired'?'Approved, not hired':k==='needs_info_stale'?'Needs info > 7 days':'';},render:app=>followUpCell(app,isAdmin||isManager)},
    {key:'duplicate',header:'Duplicate',width:180,getValue:app=>groupsFor(app.applicant_id).length?'Possible duplicate':'',render:app=>groupsFor(app.applicant_id).length?<Badge variant="outline">Possible duplicate</Badge>:null},
    {
      key: "location",
      header: "Location",
      sortable: true,
      filterable: true,
      getValue: (app) => formatApplicantLocation(app.applicants ? resolveLocation(app.applicants) : null),
      render: (app: Application) => (
        <span className="text-muted-foreground">
          {formatApplicantLocation(app.applicants ? resolveLocation(app.applicants) : null)}
        </span>
      ),
    },
    {
      key: "position",
      header: "Position",
      sortable: true,
      filterable: true,
      getValue: (app) => app.job_postings?.project_task_orders?.title || "",
      render: app => <span className="font-medium">{app.job_postings?.project_task_orders?.title}</span>,
    },
    {key:"project",header:"Project",getValue:app => app.job_postings?.project_task_orders?.projects?.name ?? ""},
    ...extraColumns,
    {
      key: "submitted",
      header: "Submitted",
      sortable: true,
      filterable: false,
      getValue: (app) => app.submitted_at || app.created_at,
      width: 310,
      render: (app: Application) => <SubmittedTime value={submissionTime(app)}/>,
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      filterable: true,
      getValue: (app) => app.status,
      render: (app: Application) => (
        <StatusPill value={app.status} />
      ),
    },
    ...(statusTabs && tab === "approved" ? [
      { key: "onboarding", header: "Onboarding", frozen: true, sortable: true, filterable: true, width: 200, getValue: (app: Application) => { const st = stageOf(app); return st ? ONBOARDING_LABEL[st] : "No worker record"; }, render: (app: Application) => onboardingChip(app) },
      { key: "also_applied", header: "Also applied", frozen: true, sortable: false, filterable: false, width: 220, getValue: (app: Application) => String(fold.alsoApplied.get(app.id)?.length ?? ""), render: (app: Application) => alsoApplied(app) },
    ] as EnhancedColumn<Application>[] : []),
    {
      key: "contacted",
      header: "Contacted",
      sortable: true,
      filterable: true,
      getValue: (app) => app.contacted_at ? "Yes" : "No",
      render: (app: Application) => (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "h-8 w-8",
                  app.contacted_at
                    ? "text-green-600 hover:text-green-700"
                    : "text-muted-foreground hover:text-foreground"
                )}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleContacted?.(app);
                }}
              >
                {app.contacted_at ? (
                  <CheckCircle2 className="h-4 w-4 fill-current" />
                ) : (
                  <Circle className="h-4 w-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {app.contacted_at
                ? `Contacted on ${format(new Date(app.contacted_at), "MMM d, yyyy")}`
                : "Mark as contacted"}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ),
    },
    {
      key: "actions",
      header: "",
      sortable: false,
      filterable: false,
      render: (app: Application) => (
        <div className="flex items-center justify-end gap-1">
          {canDecide && (statusTabs ? awaitsDecision(app.status) : app.status === "submitted") && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="text-green-600 hover:text-green-700 hover:bg-green-50"
                onClick={(e) => {
                  e.stopPropagation();
                  onApprove(app);
                }}
                title="Approve"
              >
                <CheckCircle className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={(e) => {
                  e.stopPropagation();
                  onReject(app);
                }}
                title="Reject"
              >
                <XCircle className="h-4 w-4" />
              </Button>
            </>
          )}
          {canDecide && app.status === "approved" && onReverseApproval && (
            <Button
              variant="ghost"
              size="icon"
              className="text-amber-600 hover:text-amber-700 hover:bg-amber-50"
              onClick={(e) => {
                e.stopPropagation();
                onReverseApproval(app);
              }}
              title="Reverse Approval"
            >
              <Undo2 className="h-4 w-4" />
            </Button>
          )}
          {canDecide && onRevokeApproval && (
            <Button
              variant="ghost"
              size="icon"
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={(e) => {
                e.stopPropagation();
                onRevokeApproval(app);
              }}
              title="Delete Applicant"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        Loading applications...
      </div>
    );
  }

  if (isMobile) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">{triage ? <><Button variant={mobileSort==='score'?'secondary':'outline'} size="sm" onClick={()=>setMobileSort('score')}>Best score</Button><Button variant={mobileSort==='latest'?'secondary':'outline'} size="sm" onClick={()=>setMobileSort('latest')}>Latest</Button></> : <Button variant="secondary" size="sm">Latest</Button>}<RecruitingStateFilter value={stateFilter} onChange={setStateFilter}/></div>
        {tabFilters && <div role="tablist" aria-label="Application status" className="flex gap-1 overflow-x-auto rounded-full bg-muted p-1">{tabFilters.map(f => <button key={f.value} type="button" role="tab" aria-selected={tab === f.value} onClick={() => changeTab(f.value)} className={cn("min-h-[40px] flex-1 rounded-full px-3 text-sm font-medium whitespace-nowrap", tab === f.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>{f.label}<span className="ml-1 tabular-nums text-muted-foreground">{f.count}</span></button>)}</div>}
        {triageChips}
        {followChips()}
        {unfinishedChip}
        {statusTabs && applications.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nobody here right now.</p>}
        {selection.size>0 && <div role="region" aria-label="Applicant bulk actions" className="flex flex-wrap items-center gap-2"><span>{selection.size} selected</span>{decisionButtons(applications.filter(a=>selection.has(a.id)),()=>setSelection(new Set()))}{bulkActions?.(applications.filter(a=>selection.has(a.id)),()=>setSelection(new Set()))}{(()=>{const candidates=[...new Map(applications.filter(a=>selection.has(a.id)&&a.applicants).map(a=>[a.applicant_id,a.applicants as MergeCandidate])).values()];return canMergeApplicants(isAdmin||isManager,candidates.map(r=>r.id))?<Button variant="outline" onClick={()=>setMergePair(candidates)}>Merge applicants</Button>:null;})()}<Button variant="ghost" onClick={()=>setSelection(new Set())}>Clear selection</Button></div>}
        {applications.slice(0, mobileShown).map((app) => {
          const fieldTypeMap = getFieldTypeMap(app);
          return (
            <MobileApplicationCard
              key={app.id}
              application={app}
              location={formatApplicantLocation(app.applicants ? resolveLocation(app.applicants) : null)}
              onView={onViewApplication}
              onApprove={onApprove}
              onReject={onReject}
              readOnly={!canDecide}
              onRevokeApproval={canDecide ? onRevokeApproval : undefined}
              onToggleContacted={onToggleContacted}
              fieldTypeMap={fieldTypeMap}
              certs={certSummary[app.applicant_id]}
              possibleDuplicate={groupsFor(app.applicant_id).length > 0}
              followUp={<span className="flex flex-col items-start gap-1">{followUpCell(app, isAdmin||isManager)}{onboardingChip(app)}{alsoApplied(app)}</span>}
              quickDecision={canDecide && !!statusTabs && awaitsDecision(app.status)}
              extraFields={extraColumns.length>0?<details><summary>Application answers</summary><dl className="space-y-2">{extraColumns.map(c=><div key={String(c.key)}><dt>{c.header}</dt><dd>{c.render?.(app)}</dd></div>)}</dl></details>:undefined}
              selected={selection.has(app.id)} onSelect={selectable && (isAdmin||isManager) ? ()=>{const next=new Set(selection);if(next.has(app.id))next.delete(app.id);else next.add(app.id);setSelection(next);} : undefined}
            />
          );
        })}
        {applications.length > mobileShown && <Button variant="outline" className="h-11 w-full" onClick={()=>setMobileShown(n=>n+MOBILE_PAGE)}>Show {Math.min(MOBILE_PAGE, applications.length-mobileShown)} more ({applications.length-mobileShown} not shown)</Button>}
        <ApplicantMergeDialog candidates={mergePair} onClose={()=>setMergePair(null)} onMerged={()=>setSelection(new Set())}/>
      </div>
    );
  }

  return (
    <><EnhancedDataTable
      tableId={triage ? "applications-shortlist" : "applications"}
      data={applications}
      columns={columns}
      onRowClick={onViewApplication}
      defaultSortKey={triage ? "score" : "submitted"} defaultSortDirection="desc" latestSortKey="submitted" latestSortOnMount={!triage}
      quickFilters={tabFilters} quickFilter={tab} onQuickFilterChange={changeTab}
      keepOrder={!!server?.keepOrder}
      toolbar={<>{toolbarStart}<RecruitingStateFilter value={stateFilter} onChange={setStateFilter}/>{triageChips}{followChips()}{unfinishedChip}</>}
      selectable={selectable}
      selectedIds={selection}
      onSelectionChange={setSelection}
      exportName="applicant-pool"
      bulkActions={(rows,clear)=>{const candidates=[...new Map(rows.filter(r=>r.applicants).map(r=>[r.applicant_id,r.applicants as MergeCandidate])).values()];return <>{decisionButtons(rows,clear)}{bulkActions?.(rows,clear)}{canMergeApplicants(isAdmin||isManager,candidates.map(r=>r.id))&&<Button size="sm" variant="outline" onClick={()=>setMergePair(candidates)}>Merge applicants</Button>}</>;}}
      attention={app => !app.applicants?.phone ? "Missing phone" : null}
    />{server && <div className="border-t px-3 py-2" data-testid="applications-more"><PageSizeBar page={server.page} size={server.pageSize} total={server.total} onPage={server.onPage} onSize={server.onPageSize} busy={server.loadingMore} /><p className="mt-1 text-xs text-muted-foreground">Search looks through every applicant; column filters, sorting and the chips above work on the page shown.</p></div>}<ApplicantMergeDialog candidates={mergePair} onClose={()=>setMergePair(null)} onMerged={()=>setSelection(new Set())}/></>
  );
}
