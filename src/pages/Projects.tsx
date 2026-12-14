import { useSessionState } from "@/hooks/useSessionState";
import { useTransientSelection } from "@/hooks/useTransientSelection";
import { useProjectTypes, useEventLocationIndex } from '@/hooks/useProjectEvent';
import { eventCustomers } from '@/lib/projectEvent';
import { EventCustomers, ProjectTypeChip } from '@/components/projects/EventCustomers';
import { ProjectTypesDialog } from '@/components/projects/ProjectTypesDialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { formatLocalDate } from '@/lib/dateUtils';
import { useState, useEffect, useMemo } from "react";
import { useProjectsAgentTools } from "@/hooks/useProjectsAgentTools";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageLayout } from "@/components/layout/PageLayout";
import { StatusPill, EnhancedDataTable, EnhancedColumn } from "@/components/shared/EnhancedDataTable";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Plus, Loader2, Users as UsersIcon, User, Archive, ArchiveRestore, X, Download } from "lucide-react";
import { ProjectContextMenu, ProjectRowActionsMenu, ProjectMenuItems } from "@/components/projects/ProjectContextMenu";
import { SearchInput } from "@/components/ui/search-input";
import { PullToRefreshWrapper } from "@/components/shared/PullToRefreshWrapper";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { ProjectStats } from "@/components/projects/ProjectStats";
import { ProjectFilters } from "@/components/projects/ProjectFilters";
import { ProjectEmptyState } from "@/components/projects/ProjectEmptyState";
import { ProjectFormDialog, initialProjectFormData, type ProjectFormData } from "@/components/projects/ProjectFormDialog";
import { ProjectCreateWizard } from "@/components/projects/ProjectCreateWizard";
import { ProjectSection } from "@/components/projects/ProjectSection";
import { FloatingActionButton } from "@/components/shared/FloatingActionButton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserRole } from "@/hooks/useUserRole";
import {
  useProjects,
  useAddProject,
  useUpdateProject,
  useDeleteProject,
  useArchiveProject,
  useUnarchiveProject,
  Project,
} from "@/integrations/supabase/hooks/useProjects";
import { useCustomers } from "@/integrations/supabase/hooks/useCustomers";
import { useAssignmentCountsByProject } from "@/integrations/supabase/hooks/usePersonnelProjectAssignments";
import { useJobPostingCountsByProject } from "@/integrations/supabase/hooks/useJobPostingCountsByProject";
import { useProjectCategorization, filterProjectsByCategory, ProjectCategory } from "@/hooks/useProjectCategorization";
import { format } from "date-fns";
import { stageConfig } from "@/components/projects/ProjectCard";
import { getCustomerDisplayName } from "@/utils/customerDisplayName";

type TabKey = "active" | "standby" | "completed" | "on-hold" | "archived";
const TAB_KEYS: TabKey[] = ["active", "standby", "completed", "on-hold", "archived"];

function bucketOf(p: Project): TabKey {
  if (p.archived_at) return "archived";
  if (p.stage === "standby") return "standby";
  if (p.status === "on-hold") return "on-hold";
  if (p.status === "completed" || p.stage === "complete" || p.stage === "canceled") return "completed";
  return "active";
}

const Projects = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const { isAdmin, isManager } = useUserRole();
  const canArchive = isAdmin || isManager;

  // Fetch ALL (including archived) so we can bucket + count in one pass
  const { data: allProjects, isLoading, error, refetch, isFetching } = useProjects({ includeArchived: true });
  const { data: customers } = useCustomers();
  const types = useProjectTypes(), locationIndex = useEventLocationIndex();
  const [filterType,setFilterType] = useSessionState('projects:type','all');
  const [filterCustomer,setFilterCustomer] = useSessionState('projects:customer','all');
  const locationsFor = (id:string) => (locationIndex.data || []).filter(l=>l.project_id===id);
  const customersFor = (p:Project) => eventCustomers(locationsFor(p.id),p.customer_id);
  const customerNames = (p:Project) => customersFor(p).map(r=>getCustomerDisplayName(customers?.find(c=>c.id===r.id))).join(', ');
  const addProject = useAddProject();
  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();
  const archiveProject = useArchiveProject();
  const unarchiveProject = useUnarchiveProject();

  const projectIds = allProjects?.map(p => p.id) || [];
  const { data: assignmentCounts } = useAssignmentCountsByProject(projectIds);
  const { data: jobPostingCounts } = useJobPostingCountsByProject(projectIds);

  const [search, setSearch] = useSessionState("projects:search", "");
  const [filterStage, setFilterStage] = useSessionState<string>("projects:stage", "all");
  const [filterCategory, setFilterCategory] = useSessionState<ProjectCategory>("projects:category", "all");
  const [selected, setSelected] = useTransientSelection<string[]>("projects:selection", []);
  const selectedIds = new Set(selected);
  const setSelectedIds = (next: Set<string> | ((prev: Set<string>) => Set<string>)) => setSelected(prev => [...(typeof next === "function" ? next(new Set(prev)) : next)]);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [formData, setFormData] = useState<ProjectFormData>(initialProjectFormData);

  const tabParam = (searchParams.get("tab") === "quotes" ? "standby" : searchParams.get("tab") || "active") as TabKey;
  const activeTab: TabKey = TAB_KEYS.includes(tabParam) ? tabParam : "active";
  const setActiveTab = (v: string) => {
    const next = new URLSearchParams(searchParams);
    if (v === "active") next.delete("tab"); else next.set("tab", v);
    setSearchParams(next);
    setSelectedIds(new Set());
  };

  // Bucket counts
  const bucketCounts = useMemo(() => {
    const c: Record<TabKey, number> = { active: 0, standby: 0, completed: 0, "on-hold": 0, archived: 0 };
    (allProjects || []).forEach(p => { c[bucketOf(p)]++; });
    return c;
  }, [allProjects]);

  // Non-archived (for stats)
  const nonArchived = useMemo(() => (allProjects || []).filter(p => !p.archived_at), [allProjects]);

  // Projects for current tab
  const tabProjects = useMemo(() => (allProjects || []).filter(p => bucketOf(p) === activeTab), [allProjects, activeTab]);

  // Apply search + stage filter
  const baseFilteredProjects = tabProjects.filter((p) => {
    const searchMatch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      customerNames(p).toLowerCase().includes(search.toLowerCase());
    const stageMatch = filterStage === "all" || p.stage === (filterStage === "quote" ? "standby" : filterStage);
    return searchMatch && stageMatch && (filterType==='all'||p.type_id===filterType) && (filterCustomer==='all'||customersFor(p).some(c=>c.id===filterCustomer));
  });

  const filteredProjects = filterProjectsByCategory(
    baseFilteredProjects,
    filterCategory,
    assignmentCounts,
    jobPostingCounts
  );
  useProjectsAgentTools(filteredProjects, isLoading, setSearch);

  const categorization = useProjectCategorization(
    baseFilteredProjects,
    assignmentCounts,
    jobPostingCounts
  );

  const hasActiveFilters = filterStage !== "all" || filterCategory !== "all" || !!search || filterType !== 'all' || filterCustomer !== 'all';
  const clearFilters = () => { setFilterStage("all"); setFilterCategory("all"); setSearch(""); setFilterType('all');setFilterCustomer('all'); };

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  };

  const handleBulkArchive = async () => {
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      const p = allProjects?.find(x => x.id === id);
      if (!p) continue;
      await archiveProject.mutateAsync({ id, name: p.name });
    }
    setSelectedIds(new Set());
  };

  const handleBulkUnarchive = async () => {
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      const p = allProjects?.find(x => x.id === id);
      if (!p) continue;
      await unarchiveProject.mutateAsync({ id, name: p.name });
    }
    setSelectedIds(new Set());
  };

  const isArchivedTab = activeTab === "archived";

  const staleThreshold = useMemo(() => Date.now() - 90 * 24 * 60 * 60 * 1000, []);
  const isStale = (p: Project) =>
    activeTab === "active" && !!p.updated_at && new Date(p.updated_at).getTime() < staleThreshold;

  const handleExport = async () => {
    const rows = filteredProjects.map((p) => ({
      Name: p.name,
      Type: types.data?.find(t=>t.id===p.type_id)?.code || '',
      Customers: customerNames(p),
      Locations: locationsFor(p.id).length,
      Status: p.status,
      Stage: stageConfig[p.stage]?.label || "Stand by",
      "Start Date": p.start_date || "",
      "End Date": p.end_date || "",
      City: p.city || "",
      State: p.state || "",
      "Crew Count": assignmentCounts?.[p.id] ?? 0,
    }));
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Projects");
    const stamp = format(new Date(), "yyyy-MM-dd");
    XLSX.writeFile(wb, `projects-${activeTab}-${stamp}.xlsx`);
  };

  const columns: EnhancedColumn<Project>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      filterable: true,
      getValue: (item) => item.name,
      render: (item) => (
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to={`/projects/${item.id}`}
            className="text-primary hover:underline font-medium truncate"
            title={item.name}
            onClick={(e) => e.stopPropagation()}
          >
            {item.name}
          </Link>
        </div>
      ),
    },
    {
      key: "flags", header: "Flags", width: 80, sortable: false, hideBelow: "xl",
      getValue: (item) => isStale(item) ? "Stale" : "",
      render: (item) => isStale(item) ? <Badge variant="outline" title="No updates in 90+ days" className="rounded-full text-xs font-medium border-warning/40 bg-warning/10 text-warning">Stale</Badge> : null,
    },
    {
      key: 'type', header: 'Type', width: 90, sortable:true, filterable:true,
      getValue:p=>types.data?.find(t=>t.id===p.type_id)?.code || '',
      render:p=><ProjectTypeChip type={types.data?.find(t=>t.id===p.type_id)}/>,
    },
    {
      key: "customer",
      header: "Customers",
      sortable: true,
      filterable: true,
      getValue: customerNames,
      render: (item) => <EventCustomers rows={customersFor(item)} customers={customers}/>,
    },
    {key:'locations',header:'Locations',width:90,sortable:true,getValue:p=>locationsFor(p.id).length,render:p=>locationsFor(p.id).length},
    {
      key: "start_date",
      header: "Start Date", width: 110, hideBelow: "lg",
      sortable: true,
      filterable: false,
      getValue: (item) => item.start_date,
      render: (item) => formatLocalDate(item.start_date, "MMM dd, yyyy"),
    },
    {
      key: "end_date",
      header: "End Date", width: 110, hideBelow: "xl",
      sortable: true,
      filterable: false,
      getValue: (item) => item.end_date || "",
      render: (item) => item.end_date ? formatLocalDate(item.end_date, "MMM dd, yyyy") : "-",
    },
    {
      key: "stage",
      header: "Stage", width: 100, hideBelow: "lg",
      sortable: true,
      filterable: true,
      getValue: (item) => item.stage || "standby",
      render: (item) => {
        const stage = stageConfig[item.stage] || stageConfig.standby;
        return <Badge variant={stage.variant} className={`text-xs ${stage.className}`}>{stage.label}</Badge>;
      },
    },
    {
      key: "status",
      header: "Status", width: 100,
      sortable: true,
      filterable: true,
      getValue: (item) => item.status,
      render: (item) => <StatusPill value={item.status} />,
    },
    {
      key: "team",
      header: "Team", width: 70,
      sortable: true,
      filterable: false,
      getValue: (item) => assignmentCounts?.[item.id] ?? 0,
      render: (item) => {
        const count = assignmentCounts?.[item.id] ?? 0;
        return (
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <UsersIcon className="h-4 w-4" />
            <span>{count}</span>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "",
      sortable: false,
      filterable: false,
      render: (item) => (
        <div onClick={(e) => e.stopPropagation()}>
          <ProjectRowActionsMenu project={item} onEdit={handleEdit} />
        </div>
      ),
    },
  ];

  const handleEdit = (project: Project) => {
    setEditingProject(project);
    setFormData({
      name: project.name,
      type_id:project.type_id || '',
      status: project.status,
      stage: project.stage || "standby",
      start_date: project.start_date,
      end_date: project.end_date || "",
      description: project.description || "",
      address: project.address || "",
      city: project.city || "",
      state: project.state || "",
      zip: project.zip || "",
      poc_name: project.poc_name || "",
      poc_phone: project.poc_phone || "",
      poc_email: project.poc_email || "",
      time_clock_enabled: (project as any).time_clock_enabled || false,
      require_clock_location: (project as any).require_clock_location ?? true,
      mandatory_payroll: project.mandatory_payroll || false,
    });
    setIsDialogOpen(true);
  };

  const handleDelete = (id: string) => { deleteProject.mutate(id); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const submitFields = formData;
    const submitData = {
      ...submitFields,
      type_id:formData.type_id || null,
      end_date: formData.end_date || null,
      description: formData.description || null,
      address: formData.address || null,
      city: formData.city || null,
      state: formData.state || null,
      zip: formData.zip || null,
      poc_name: formData.poc_name || null,
      poc_phone: formData.poc_phone || null,
      poc_email: formData.poc_email || null,
      mandatory_payroll: formData.mandatory_payroll,
    };
    if (editingProject) {
      await updateProject.mutateAsync({ id: editingProject.id, ...submitData });
    } else {
      await addProject.mutateAsync(submitData);
    }
    setIsDialogOpen(false);
    setEditingProject(null);
    setFormData(initialProjectFormData);
  };

  const openNewDialog = () => {
    setEditingProject(null);
    setFormData(initialProjectFormData);
    setIsWizardOpen(true);
  };

  useEffect(() => {
    if (searchParams.get("action") === "add") {
      openNewDialog();
      searchParams.delete("action");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const renderProjectCards = (projectList: Project[]) => isMobile ? renderProjectTable(projectList, `projects-phone-${projectList[0]?.id ?? 'empty'}`) : (
    <div className="grid gap-2 grid-cols-1 sm:grid-cols-2">
      {projectList.map((project) => (
        <ProjectContextMenu key={project.id} project={project} onEdit={handleEdit}>
          <div>
            <ProjectCard
              project={project}
              customerName={customerNames(project)}
              assignmentCount={assignmentCounts?.[project.id] ?? 0}
              onEdit={() => handleEdit(project)}
              onDelete={() => handleDelete(project.id)}
              onClick={() => navigate(`/projects/${project.id}`)}
              compact
              stale={isStale(project)}
              selectable={canArchive}
              selected={selectedIds.has(project.id)}
              onSelectChange={(c) => toggleSelect(project.id, c)}
              extraActions={<ProjectRowActionsMenu project={project} onEdit={handleEdit} />}
            />
          </div>
        </ProjectContextMenu>
      ))}
    </div>
  );

  const renderProjectTable = (projectList: Project[], tableId: string) => (
    <EnhancedDataTable
      fillViewport
      searchable={!isMobile}
      searchValue={isMobile ? undefined : search}
      onSearchChange={isMobile ? undefined : setSearch}
      quickFilters={isMobile ? undefined : TAB_KEYS.map(k => ({value:k,label:tabLabel(k),count:bucketCounts[k]}))}
      quickFilter={activeTab}
      onQuickFilterChange={setActiveTab}
      filterContent={projectFilterControls}
      tableId={tableId}
      data={projectList}
      columns={columns}
      rowHref={(item) => `/projects/${item.id}`}
      mobileCard={p => { const t = types.data?.find(x => x.id === p.type_id); const n = locationsFor(p.id).length; const crew = assignmentCounts?.[p.id] ?? 0; return <div className="flex items-center gap-1 min-w-0">
        <Link to={`/projects/${p.id}`} className="flex-1 min-w-0 py-1">
          <div className="flex items-center gap-1.5 min-w-0"><span className="font-medium text-sm truncate">{p.name}</span>{t?.code && <span className="text-[11px] text-muted-foreground shrink-0">{t.code}</span>}<span className="shrink-0 ml-auto"><StatusPill value={p.status} /></span></div>
          <p className="text-xs text-muted-foreground truncate">{customerNames(p) || 'No customer'} · {n} {n === 1 ? 'location' : 'locations'} · {crew} crew{isStale(p) ? ' · Stale' : ''}</p>
        </Link>
        <div onClick={e => { e.preventDefault(); e.stopPropagation(); }}><ProjectRowActionsMenu project={p} onEdit={handleEdit} /></div>
      </div>; }}
      selectable={canArchive}
      selectedIds={selectedIds}
      onSelectionChange={setSelectedIds}
      exportName="projects"
      onEdit={handleEdit} onAdd={openNewDialog} entityName="project"
      rowMenu={p=><ProjectMenuItems project={p} onEdit={handleEdit}/>}
      canSetActive={p=>!p.archived_at && p.status!=='completed'}
      onSetActive={async(rows,active)=>{for(const p of rows)await updateProject.mutateAsync({id:p.id,status:active?'active':'on-hold'});}}
      bulkActions={() => canArchive ? <Button size="sm" variant="outline" disabled={archiveProject.isPending || unarchiveProject.isPending} onClick={isArchivedTab ? handleBulkUnarchive : handleBulkArchive}>{isArchivedTab ? "Unarchive selected" : "Archive selected"}</Button> : null}
    />
  );

  const showGroupedView = activeTab === "active" && filterCategory === "all" && baseFilteredProjects.length > 0;

  const tabLabel = (k: TabKey) => {
    const labels: Record<TabKey, string> = {
      active: "Active",
      standby: "Stand by",
      completed: "Completed",
      "on-hold": "On-Hold",
      archived: "Archived",
    };
    return labels[k];
  };

  const projectFilterControls = <>              <ProjectFilters
                filterStatus="all"
                setFilterStatus={() => {}}
                filterStage={filterStage === "quote" ? "standby" : filterStage}
                setFilterStage={setFilterStage}
                filterCategory={filterCategory}
                setFilterCategory={setFilterCategory}
                activeFiltersCount={hasActiveFilters ? 1 : 0}
                onClearFilters={clearFilters}
                search={search}
                inline
                hideStatus
              />
              <Select value={filterType} onValueChange={setFilterType}><SelectTrigger aria-label="Filter project type" className="w-40"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All types</SelectItem>{types.data?.map(t=><SelectItem key={t.id} value={t.id}>{t.code} — {t.name}</SelectItem>)}</SelectContent></Select>
              <Select value={filterCustomer} onValueChange={setFilterCustomer}><SelectTrigger aria-label="Filter project customer" className="w-48"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All customers</SelectItem>{customers?.map(c=><SelectItem key={c.id} value={c.id}>{getCustomerDisplayName(c)}</SelectItem>)}</SelectContent></Select>
<Button variant="ghost" size="sm" onClick={clearFilters}>Clear filters</Button></>;

  return (
    <>
      <SEO
        title="Projects"
        description="Manage and track all your business projects with Command X"
        keywords="project management, customer projects, project tracking, project status"
      />
      <PageLayout
        title="Projects"
        desktopCompact
        description={isMobile ? undefined : "Manage customer projects and track their status"}
        actions={
          !isMobile ? (
            <div className="flex gap-2">{canArchive&&<ProjectTypesDialog/>}<Button variant="glow" onClick={openNewDialog}>
              <Plus className="h-4 w-4" />
              Add Project
            </Button></div>
          ) : undefined
        }
      >
        <div data-viewport-list className="desktop-list-page">
        <PullToRefreshWrapper onRefresh={refetch} isRefreshing={isFetching}>
          {!isLoading && !error && allProjects && (
            <ProjectStats
              projects={nonArchived}
              individualCount={categorization.counts.individual}
              teamCount={categorization.counts.team}
            />
          )}

          <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-4 min-[1180px]:hidden">
            <div className="overflow-x-auto -mx-1 px-1">
              <TabsList className="w-max">
                {TAB_KEYS.map(k => (
                  <TabsTrigger key={k} value={k} className="gap-1.5">
                    {tabLabel(k)}
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                      {bucketCounts[k]}
                    </Badge>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </Tabs>

          <div className="mb-4 overflow-hidden min-[1180px]:hidden">
            <div className="flex flex-wrap items-center gap-2 w-full">
              <div className="flex-1 min-w-[200px] max-w-md">
                <SearchInput
                  placeholder="Search projects..."
                  value={search}
                  onChange={setSearch}
                  className="bg-secondary border-border w-full"
                />
              </div>
              {projectFilterControls}
              {isMobile&&canArchive&&<ProjectTypesDialog/>}
              {(locationIndex.error||types.error)&&<span role="alert" className="text-destructive text-sm">Event summaries unavailable</span>}
              <div className="ml-auto">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExport}
                  disabled={filteredProjects.length === 0}
                >
                  <Download className="h-4 w-4 mr-1.5" />
                  Export
                </Button>
              </div>
            </div>
          </div>

          {isLoading && (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          )}

          {error && (
            <div className="text-center py-12 text-destructive">
              Error loading projects: {error.message}
            </div>
          )}

          <div className="hidden min-[1180px]:block">{!isLoading && !error && renderProjectTable(filteredProjects, "projects-grid")}</div>

          {!isLoading && !error && filteredProjects.length === 0 && !showGroupedView && (
            <div className="min-[1180px]:hidden"><ProjectEmptyState
              hasFilters={hasActiveFilters}
              onAddProject={openNewDialog}
              onClearFilters={clearFilters}
            /></div>
          )}

          {!isLoading && !error && showGroupedView && (
            <>
              <div className="block min-[1180px]:hidden">
                <ProjectSection
                  title="Team Projects"
                  icon={<UsersIcon className="h-4 w-4" />}
                  count={categorization.counts.team}
                  storageKey="projects-section-team"
                  defaultOpen
                >
                  {renderProjectCards(categorization.teamProjects)}
                </ProjectSection>
                <ProjectSection
                  title="Individual Contracts"
                  icon={<User className="h-4 w-4" />}
                  count={categorization.counts.individual}
                  storageKey="projects-section-individual"
                >
                  {renderProjectCards(categorization.individualProjects)}
                </ProjectSection>
              </div>

            </>
          )}

          {!isLoading && !error && !showGroupedView && filteredProjects.length > 0 && (
            <>
              <div className="block min-[1180px]:hidden">
                {renderProjectCards(filteredProjects)}
              </div>

            </>
          )}
        </PullToRefreshWrapper>
        </div>

        {/* Floating bulk action bar */}
        {canArchive && selectedIds.size > 0 && (
          <div className="min-[1180px]:hidden fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-popover border border-border shadow-xl rounded-full px-4 py-2 flex items-center gap-3">
            <span className="text-sm font-medium">{selectedIds.size} selected</span>
            {isArchivedTab ? (
              <Button size="sm" onClick={handleBulkUnarchive} disabled={unarchiveProject.isPending}>
                <ArchiveRestore className="h-4 w-4 mr-1" /> Unarchive selected
              </Button>
            ) : (
              <Button size="sm" onClick={handleBulkArchive} disabled={archiveProject.isPending}>
                <Archive className="h-4 w-4 mr-1" /> Archive selected
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}

        <ProjectFormDialog
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          onSubmit={handleSubmit}
          formData={formData}
          setFormData={setFormData}
          editingProject={editingProject}
          isSubmitting={addProject.isPending || updateProject.isPending}
        />

        <ProjectCreateWizard open={isWizardOpen} onOpenChange={setIsWizardOpen} />

        <FloatingActionButton
          onClick={openNewDialog}
          icon={<Plus className="h-5 w-5" />}
        />
      </PageLayout>
    </>
  );
};

export default Projects;
