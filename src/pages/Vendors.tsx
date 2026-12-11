import { useState, useEffect, useRef } from "react";
import { AgencyPortalLinks } from '@/components/vendors/AgencyPortalLinks';
import { VendorLogoUpload } from '@/components/vendors/VendorLogoUpload';
import { useNavigate, Link } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageLayout } from "@/components/layout/PageLayout";
import { EnhancedDataTable, EnhancedColumn } from "@/components/shared/EnhancedDataTable";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Edit, Trash2, Loader2, Tag, X, ChevronDown, ChevronUp, MapPin, DollarSign, RefreshCw, Send } from "lucide-react";
import { SendVendorOnboardingDialog } from "@/components/vendors/SendVendorOnboardingDialog";
import { SendOnboardingSearchDialog } from "@/components/vendors/SendOnboardingSearchDialog";
import { AddVendorChoiceDialog } from "@/components/vendors/AddVendorChoiceDialog";
import { SendOnboardingInviteDialog } from "@/components/vendors/SendOnboardingInviteDialog";
import { SearchInput } from "@/components/ui/search-input";
import { PullToRefreshWrapper } from "@/components/shared/PullToRefreshWrapper";
import { VendorCard } from "@/components/vendors/VendorCard";
import { VendorStats } from "@/components/vendors/VendorStats";
import { VendorFilters } from "@/components/vendors/VendorFilters";
import { VendorEmptyState } from "@/components/vendors/VendorEmptyState";
import { useIsMobile } from "@/hooks/use-mobile";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useVendorsPage,
  VENDOR_TABS,
  type VendorTab,
  useAddVendor,
  useUpdateVendor,
  useDeleteVendor,
  useBatchDeleteVendors,
  useBatchUpdateVendorType,
  Vendor,
  VendorType,
} from "@/integrations/supabase/hooks/useVendors";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSearchParams } from "react-router-dom";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PageSizeBar } from "@/components/staffing/PageSizeBar";
import { readPageSize, savePageSize, pageWindow } from "@/lib/pageSize";
import { useExpenseCategories } from "@/integrations/supabase/hooks/useExpenseCategories";
import { useQuickBooksConfig, useSyncSingleVendor, useImportVendorsFromQB, useQuickBooksVendorMappings } from "@/integrations/supabase/hooks/useQuickBooks";
import { QuickBooksSyncBadge } from "@/components/quickbooks/QuickBooksSyncBadge";
import type { Database } from "@/integrations/supabase/types";

type Personnel = Database["public"]["Tables"]["personnel"]["Row"];

const vendorTypeColors: Record<string, string> = {
  contractor: "bg-blue-500/10 text-blue-500 border-blue-500/20",
  personnel: "bg-purple-500/10 text-purple-500 border-purple-500/20",
  supplier: "bg-amber-500/10 text-amber-500 border-amber-500/20",
};

const PAYMENT_TERMS_OPTIONS = [
  { value: "due_on_receipt", label: "Due on Receipt" },
  { value: "net_15", label: "Net 15" },
  { value: "net_30", label: "Net 30" },
  { value: "net_45", label: "Net 45" },
  { value: "net_60", label: "Net 60" },
];

interface VendorFormData {
  name: string;
  email: string;
  phone: string;
  company: string;
  specialty: string;
  status: "active" | "inactive";
  vendor_type: VendorType;
  insurance_expiry: string;
  license_number: string;
  w9_on_file: boolean;
  // Address fields
  address: string;
  city: string;
  state: string;
  zip: string;
  // Tax fields
  tax_id: string;
  track_1099: boolean;
  // Billing fields
  billing_rate: string;
  payment_terms: string;
  account_number: string;
  // Accounting fields
  default_expense_category_id: string;
  opening_balance: string;
  // Notes
  notes: string;
}

const initialFormData: VendorFormData = {
  name: "",
  email: "",
  phone: "",
  company: "",
  specialty: "",
  status: "active",
  vendor_type: "supplier",
  insurance_expiry: "",
  license_number: "",
  w9_on_file: false,
  address: "",
  city: "",
  state: "",
  zip: "",
  tax_id: "",
  track_1099: false,
  billing_rate: "",
  payment_terms: "",
  account_number: "",
  default_expense_category_id: "",
  opening_balance: "",
  notes: "",
};

const VENDOR_SIZE_KEY = "vendors-page-size";

const Vendors = () => {
  const navigate = useNavigate();
  const { data: expenseCategories } = useExpenseCategories("vendor");
  
  const addVendor = useAddVendor();
  const updateVendor = useUpdateVendor();
  const deleteVendor = useDeleteVendor();
  const batchDeleteVendors = useBatchDeleteVendors();
  const batchUpdateVendorType = useBatchUpdateVendorType();
  const { data: qbConfig } = useQuickBooksConfig();
  const syncVendorToQB = useSyncSingleVendor();
  const importVendorsFromQB = useImportVendorsFromQB();
  const { data: vendorMappings } = useQuickBooksVendorMappings();
  const isMobile = useIsMobile();

  // Create a map for quick lookup of vendor sync status
  const vendorSyncStatusMap = new Map(
    vendorMappings?.map((m) => [m.vendor_id, m.sync_status as 'synced' | 'pending' | 'error']) || []
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [isOnboardingDialogOpen, setIsOnboardingDialogOpen] = useState(false);
  const [onboardingVendor, setOnboardingVendor] = useState<Vendor | null>(null);
  const [additionalInfoOpen, setAdditionalInfoOpen] = useState(false);
  const [isSendOnboardingSearchOpen, setIsSendOnboardingSearchOpen] = useState(false);
  const [isChoiceDialogOpen, setIsChoiceDialogOpen] = useState(false);
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false);

  // Batch selection state
  const [selectedVendors, setSelectedVendors] = useState<string[]>([]);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isTypeChangeDialogOpen, setIsTypeChangeDialogOpen] = useState(false);
  const [targetType, setTargetType] = useState<VendorType>("supplier");

  const [formData, setFormData] = useState<VendorFormData>(initialFormData);

  // One page at a time: the tab, search and status are applied on the server; the tab and page live in the URL.
  const [params, setParams] = useSearchParams();
  const tab: VendorTab = (VENDOR_TABS.find((t) => t.value === params.get("tab"))?.value ?? "agency");
  const pageNo = Math.max(1, Number(params.get("page")) || 1);
  const [pageSize, setPageSize] = useState(() => readPageSize(VENDOR_SIZE_KEY, 50));
  const query = useDebouncedValue(search.trim());
  const setPage = (n: number, push = true) => setParams((prev) => { const next = new URLSearchParams(prev); if (n <= 1) next.delete("page"); else next.set("page", String(n)); return next; }, { replace: !push });
  const setTab = (t: VendorTab) => { setSelectedVendors([]); setParams((prev) => { const next = new URLSearchParams(prev); next.set("tab", t); next.delete("page"); return next; }); };
  const firstFilter = useRef(true);
  useEffect(() => { if (firstFilter.current) { firstFilter.current = false; return; } setPage(1, false); setSelectedVendors([]); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [query, statusFilter, pageSize]);
  const pageQ = useVendorsPage({ tab, search: query, status: statusFilter, page: pageNo, size: pageSize });
  const pageRows = (pageQ.data?.rows ?? []) as unknown as Vendor[];
  const tabTotal = pageQ.data?.total ?? 0;
  const listPage = pageQ.data ? pageWindow(pageNo, pageSize, tabTotal).page : pageNo;
  useEffect(() => { if (pageQ.data && listPage !== pageNo) setPage(listPage, false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [listPage, pageNo, !!pageQ.data]);
  const isLoading = pageQ.isLoading, error = pageQ.error as Error | null, isFetching = pageQ.isFetching, refetch = pageQ.refetch;
  const total = pageQ.data?.all ?? 0, active = pageQ.data?.active ?? 0, inactive = pageQ.data?.inactive ?? 0;
  // The onboarding search needs every vendor's name and contact, loaded only when that dialog opens.
  const onboardingList = useQuery({ queryKey: ["vendors", "onboarding-search"], enabled: isSendOnboardingSearchOpen, staleTime: 60000, queryFn: async () => {
    const { data, error } = await supabase.from("vendors").select("id,name,email,phone,onboarding_status").order("name");
    if (error) throw error;
    return data as unknown as Vendor[];
  } });

  // Selection handlers
  const handleSelectVendor = (id: string) => {
    setSelectedVendors((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedVendors.length === pageRows.length) {
      setSelectedVendors([]);
    } else {
      setSelectedVendors(pageRows.map((v) => v.id));
    }
  };

  const handleBatchDelete = async () => {
    await batchDeleteVendors.mutateAsync(selectedVendors);
    setSelectedVendors([]);
    setIsDeleteDialogOpen(false);
  };

  const handleBatchTypeChange = async () => {
    await batchUpdateVendorType.mutateAsync({ ids: selectedVendors, vendor_type: targetType });
    setSelectedVendors([]);
    setIsTypeChangeDialogOpen(false);
  };

  // Vendor columns for EnhancedDataTable
  const vendorColumns: EnhancedColumn<Vendor>[] = [
    {
      key: "select",
      header: "",
      sortable: false,
      filterable: false,
      render: (item) => (
        <Checkbox
          checked={selectedVendors.includes(item.id)}
          onCheckedChange={() => handleSelectVendor(item.id)}
          onClick={(e) => e.stopPropagation()}
        />
      ),
    },
    { 
      key: "name", 
      header: "Vendor Name",
      sortable: true,
      filterable: true,
      getValue: (item) => item.name,
      render: (item) => (
        <Link 
          to={`/vendors/${item.id}`}
          className="text-primary hover:underline font-medium"
          onClick={(e) => e.stopPropagation()}
        >
          {item.name}
        </Link>
      ),
    },
    { 
      key: "company", 
      header: "Company",
      sortable: true,
      filterable: true,
      getValue: (item) => item.company || "",
    },
    { 
      key: "specialty", 
      header: "Specialty",
      sortable: true,
      filterable: true,
      getValue: (item) => item.specialty || "",
    },
    {
      key: "vendor_type",
      header: "Type",
      sortable: true,
      filterable: true,
      getValue: (item) => item.vendor_type,
      render: (item) => (
        <span className="flex flex-wrap items-center gap-1">
          <Badge variant="outline" className={vendorTypeColors[item.vendor_type]}>
            {item.vendor_type}
          </Badge>
          {(item as { needs_review?: boolean }).needs_review && <Badge variant="outline" className="border-warning/50 text-warning" title="The saved type does not match how this vendor is used. Review it; nothing is changed automatically.">Needs review</Badge>}
        </span>
      ),
    },
    { 
      key: "email", 
      header: "Email",
      sortable: true,
      filterable: true,
      getValue: (item) => item.email,
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      filterable: true,
      getValue: (item) => item.status,
      render: (item) => <StatusBadge status={item.status} />,
    },
    // Only show QB Status column if QuickBooks is connected
    ...(qbConfig?.is_connected ? [{
      key: "qb_status" as const,
      header: "QB Status",
      sortable: false,
      filterable: false,
      render: (item: Vendor) => {
        const syncStatus = vendorSyncStatusMap.get(item.id);
        if (!syncStatus) {
          return <QuickBooksSyncBadge status="not_synced" size="sm" />;
        }
        return <QuickBooksSyncBadge status={syncStatus} size="sm" />;
      },
    }] : []),
    {
      key: "actions",
      header: "",
      sortable: false,
      filterable: false,
      render: (item) => (
        <div className="flex items-center gap-2">
          <AgencyPortalLinks vendorId={item.id} compact/>
          {item.onboarding_status !== "completed" && (
            <Button
              variant="ghost"
              size="icon"
              title={item.onboarding_status === "invited" ? "Resend Onboarding" : "Send Onboarding"}
              onClick={(e) => {
                e.stopPropagation();
                setOnboardingVendor(item);
                setIsOnboardingDialogOpen(true);
              }}
            >
              <Send className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.stopPropagation();
              handleEdit(item);
            }}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(item.id);
            }}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      ),
    },
  ];

  // The list carries only what it shows, so Edit reads the full record first.
  const handleEdit = async (row: Vendor) => {
    const { data, error } = await supabase.from("vendors").select("*").eq("id", row.id).maybeSingle();
    if (error || !data) { toast.error("Could not open this vendor. Try again."); return; }
    const vendor = data as unknown as Vendor;
    setEditingVendor(vendor);
    setFormData({
      name: vendor.name,
      email: vendor.email,
      phone: vendor.phone || "",
      company: vendor.company || "",
      specialty: vendor.specialty || "",
      status: vendor.status,
      vendor_type: vendor.vendor_type,
      insurance_expiry: vendor.insurance_expiry || "",
      license_number: vendor.license_number || "",
      w9_on_file: vendor.w9_on_file,
      address: vendor.address || "",
      city: vendor.city || "",
      state: vendor.state || "",
      zip: vendor.zip || "",
      tax_id: vendor.tax_id || "",
      track_1099: vendor.track_1099 || false,
      billing_rate: vendor.billing_rate?.toString() || "",
      payment_terms: vendor.payment_terms || "",
      account_number: vendor.account_number || "",
      default_expense_category_id: vendor.default_expense_category_id || "",
      opening_balance: vendor.opening_balance?.toString() || "",
      notes: vendor.notes || "",
    });
    // Open additional info if any of those fields have values
    const hasAdditionalInfo = vendor.tax_id || vendor.track_1099 || vendor.billing_rate ||
      vendor.payment_terms || vendor.account_number || vendor.default_expense_category_id ||
      vendor.opening_balance || vendor.notes;
    setAdditionalInfoOpen(!!hasAdditionalInfo);
    setIsDialogOpen(true);
  };

  const handleDelete = (id: string) => {
    deleteVendor.mutate(id);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const vendorData = {
      name: formData.name,
      email: formData.email,
      phone: formData.phone || null,
      company: formData.company || null,
      specialty: formData.specialty || null,
      status: formData.status,
      vendor_type: formData.vendor_type,
      insurance_expiry: formData.insurance_expiry || null,
      license_number: formData.license_number || null,
      w9_on_file: formData.w9_on_file,
      address: formData.address || null,
      city: formData.city || null,
      state: formData.state || null,
      zip: formData.zip || null,
      tax_id: formData.tax_id || null,
      track_1099: formData.track_1099,
      billing_rate: formData.billing_rate ? parseFloat(formData.billing_rate) : null,
      payment_terms: formData.payment_terms || null,
      account_number: formData.account_number || null,
      default_expense_category_id: formData.default_expense_category_id || null,
      opening_balance: formData.opening_balance ? parseFloat(formData.opening_balance) : null,
      notes: formData.notes || null,
    };

    if (editingVendor) {
      await updateVendor.mutateAsync({
        id: editingVendor.id,
        ...vendorData,
      });
    } else {
      const newVendor = await addVendor.mutateAsync({
        ...vendorData,
        rating: null,
        user_id: null,
        onboarding_status: null,
        onboarding_completed_at: null,
        bank_name: null,
        bank_account_type: null,
        bank_routing_number: null,
        bank_account_number: null,
        w9_signature: null,
        w9_signed_at: null,
        vendor_agreement_signature: null,
        vendor_agreement_signed_at: null,
        citizenship_status: null,
        immigration_status: null,
        itin: null,
        business_type: null,
        contact_name: null,
        contact_title: null,
        years_in_business: null,
        website: null,
      });

      // Auto-sync to QuickBooks if connected
      if (qbConfig?.is_connected && newVendor?.id) {
        try {
          await syncVendorToQB.mutateAsync(newVendor.id);
          toast.success("Vendor synced to QuickBooks");
        } catch (error) {
          console.error("QuickBooks sync failed:", error);
          toast.warning("Vendor created but QuickBooks sync failed. You can sync manually later.");
        }
      }
    }

    setIsDialogOpen(false);
    setEditingVendor(null);
    setFormData(initialFormData);
    setAdditionalInfoOpen(false);
  };

  const openNewDialog = () => {
    setEditingVendor(null);
    setFormData(initialFormData);
    setAdditionalInfoOpen(false);
    setIsDialogOpen(true);
  };

  const handleAddVendorClick = () => {
    setIsChoiceDialogOpen(true);
  };

  return (
    <>
      <SEO
        title="Vendors & Agencies"
        description="Manage your vendor relationships and contacts with Command X"
        keywords="vendor management, vendor contacts, supplier management, vendor profiles"
      />
      <PageLayout
        title="Vendors & Agencies"
        description="Manage your vendor profiles and work orders"
        actions={
          (
            <div className="flex items-center gap-2">
              {qbConfig?.is_connected && (
                <Button
                  variant="outline"
                  onClick={() => importVendorsFromQB.mutate(undefined)}
                  disabled={importVendorsFromQB.isPending}
                >
                  {importVendorsFromQB.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  {importVendorsFromQB.isPending ? "Syncing..." : "Sync from QuickBooks"}
                </Button>
              )}
              <Button variant="outline" onClick={() => setIsSendOnboardingSearchOpen(true)}>
                <Send className="h-4 w-4" />
                Send Onboarding
              </Button>
              <Button variant="glow" onClick={handleAddVendorClick}>
                <Plus className="h-4 w-4" />
                Add Vendor
              </Button>
            </div>
          )
        }
      >
        <PullToRefreshWrapper onRefresh={refetch} isRefreshing={isFetching}>
          <VendorStats total={total} active={active} inactive={inactive} />

          <div role="tablist" aria-label="Vendor groups" className="mb-3 flex gap-1 overflow-x-auto rounded-lg bg-muted p-1" data-testid="vendor-tabs">
            {VENDOR_TABS.map((t) => (
              <button key={t.value} type="button" role="tab" aria-selected={tab === t.value} onClick={() => setTab(t.value)} data-testid={`vendor-tab-${t.value}`}
                className={`min-h-11 shrink-0 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${tab === t.value ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}>
                {t.label} <span className="tabular-nums">{pageQ.data ? pageQ.data.tabs[t.value] : "…"}</span>
              </button>
            ))}
          </div>
          {!!pageQ.data?.needs_review && <p className="mb-3 text-xs text-muted-foreground" data-testid="vendor-needs-review">{pageQ.data.needs_review} vendor{pageQ.data.needs_review === 1 ? "" : "s"} marked Needs review: the saved type does not match how the vendor is used. Nothing is changed automatically.</p>}

          {/* Search & Filters - Combined Row */}
          <div className="mb-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3">
            <div className="w-full sm:w-48 md:w-56 lg:w-64 shrink-0">
              <SearchInput
                placeholder="Search vendors..."
                value={search}
                onChange={setSearch}
                className="bg-secondary border-border"
              />
            </div>
            <VendorFilters
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
            />
          </div>

          {/* Loading & Error States */}
          {isLoading && (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          )}

          {error && (
            <div className="text-center py-12 text-destructive">
              Error loading vendors: {error.message}
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !error && pageRows.length === 0 && (
            <VendorEmptyState onAddVendor={openNewDialog} isFiltered={!!query || statusFilter !== "all" || (pageQ.data?.all ?? 0) > 0} />
          )}

          {!isLoading && !error && pageRows.length > 0 && (
            <>
              <PageSizeBar noun="Vendors" className="mb-3" page={listPage} size={pageSize} total={tabTotal} busy={pageQ.isPlaceholderData} onPage={(n) => { setSelectedVendors([]); setPage(n); }} onSize={(n) => { savePageSize(VENDOR_SIZE_KEY, n); setPageSize(n); }} />
              {isMobile ? (
                <div className="grid gap-4">
                  {pageRows.map((vendor, index) => (
                    <VendorCard key={vendor.id} vendor={vendor} onEdit={handleEdit} onDelete={handleDelete} index={index} isSelected={selectedVendors.includes(vendor.id)} onSelect={handleSelectVendor} />
                  ))}
                </div>
              ) : (
                <EnhancedDataTable tableId="vendors" data={pageRows} columns={vendorColumns} onRowClick={(vendor) => navigate(`/vendors/${vendor.id}`)} />
              )}
              <PageSizeBar noun="Vendors" className="mt-3" page={listPage} size={pageSize} total={tabTotal} busy={pageQ.isPlaceholderData} onPage={(n) => { setSelectedVendors([]); setPage(n); window.scrollTo({ top: 0 }); }} onSize={(n) => { savePageSize(VENDOR_SIZE_KEY, n); setPageSize(n); }} />
            </>
          )}
        </PullToRefreshWrapper>

        {/* Bulk Actions Toolbar - Only show for vendors, not personnel */}
        {selectedVendors.length > 0 && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-card border border-border rounded-lg shadow-lg p-4 flex items-center gap-4 z-40 animate-fade-in">
            <span className="text-sm font-medium">{selectedVendors.length} vendor(s) selected</span>
            <Button variant="outline" size="sm" onClick={() => setIsTypeChangeDialogOpen(true)}>
              <Tag className="h-4 w-4 mr-2" />
              Change Type
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setIsDeleteDialogOpen(true)}>
              <Trash2 className="h-4 w-4 mr-2" />
              Delete Selected
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelectedVendors([])}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {selectedVendors.length} Vendor(s)?</AlertDialogTitle>
              <AlertDialogDescription>
                This action cannot be undone. These vendors will be permanently deleted from your
                system.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleBatchDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Type Change Dialog */}
        <Dialog open={isTypeChangeDialogOpen} onOpenChange={setIsTypeChangeDialogOpen}>
          <DialogContent className="bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-heading">Change Vendor Type</DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <Label htmlFor="targetType" className="mb-2 block">
                Select new type for {selectedVendors.length} vendor(s)
              </Label>
              <Select value={targetType} onValueChange={(v: VendorType) => setTargetType(v)}>
                <SelectTrigger className="bg-secondary border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="contractor">Contractor</SelectItem>
                  <SelectItem value="personnel">Personnel</SelectItem>
                  <SelectItem value="supplier">Supplier</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsTypeChangeDialogOpen(false)}>
                Cancel
              </Button>
              <Button variant="glow" onClick={handleBatchTypeChange}>
                Apply to {selectedVendors.length} Vendors
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add/Edit Dialog */}
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="bg-card border-border max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="font-heading">
                {editingVendor ? "Edit Vendor" : "Add New Vendor"}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Basic Information */}
              <div className="space-y-4">
                {editingVendor&&<VendorLogoUpload vendorId={editingVendor.id} logoUrl={editingVendor.logo_url}/>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="name">Vendor Name *</Label>
                    <Input
                      id="name"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      className="bg-secondary border-border"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="company">Company</Label>
                    <Input
                      id="company"
                      value={formData.company}
                      onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                      className="bg-secondary border-border"
                    />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="email">Email *</Label>
                    <Input
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      required
                      className="bg-secondary border-border"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="bg-secondary border-border"
                    />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="specialty">Specialty</Label>
                    <Input
                      id="specialty"
                      value={formData.specialty}
                      onChange={(e) => setFormData({ ...formData, specialty: e.target.value })}
                      placeholder="e.g., Electrical, Plumbing"
                      className="bg-secondary border-border"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="vendor_type">Vendor Type</Label>
                    <Select
                      value={formData.vendor_type}
                      onValueChange={(value: VendorType) =>
                        setFormData({ ...formData, vendor_type: value })
                      }
                    >
                      <SelectTrigger className="bg-secondary border-border">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="contractor">Contractor</SelectItem>
                        <SelectItem value="personnel">Personnel</SelectItem>
                        <SelectItem value="supplier">Supplier</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="status">Status</Label>
                  <Select
                    value={formData.status}
                    onValueChange={(value: "active" | "inactive") =>
                      setFormData({ ...formData, status: value })
                    }
                  >
                    <SelectTrigger className="bg-secondary border-border">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Address Section */}
              <div className="space-y-4 border-t border-border pt-4">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <MapPin className="h-4 w-4" />
                  Address
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="address">Street Address</Label>
                    <Input
                      id="address"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder="123 Main St"
                      className="bg-secondary border-border"
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-2">
                      <Label htmlFor="city">City</Label>
                      <Input
                        id="city"
                        value={formData.city}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        className="bg-secondary border-border"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="state">State</Label>
                      <Input
                        id="state"
                        value={formData.state}
                        onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                        placeholder="TX"
                        className="bg-secondary border-border"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="zip">ZIP</Label>
                      <Input
                        id="zip"
                        value={formData.zip}
                        onChange={(e) => setFormData({ ...formData, zip: e.target.value })}
                        className="bg-secondary border-border"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Additional Info Section (Collapsible) */}
              <Collapsible open={additionalInfoOpen} onOpenChange={setAdditionalInfoOpen}>
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" className="w-full justify-between border-t border-border rounded-none pt-4">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <DollarSign className="h-4 w-4" />
                      Additional Info
                    </span>
                    {additionalInfoOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-6 pt-4">
                  {/* Taxes */}
                  <div className="space-y-4">
                    <Label className="text-xs uppercase text-muted-foreground tracking-wider">Taxes</Label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="tax_id">Tax ID / SSN</Label>
                        <Input
                          id="tax_id"
                          value={formData.tax_id}
                          onChange={(e) => setFormData({ ...formData, tax_id: e.target.value })}
                          placeholder="XX-XXXXXXX"
                          className="bg-secondary border-border"
                        />
                      </div>
                      <div className="flex items-center space-x-2 pt-6">
                        <Checkbox
                          id="track_1099"
                          checked={formData.track_1099}
                          onCheckedChange={(checked) => setFormData({ ...formData, track_1099: !!checked })}
                        />
                        <Label htmlFor="track_1099" className="cursor-pointer">Track payments for 1099</Label>
                      </div>
                    </div>
                  </div>

                  {/* Expense Rates */}
                  <div className="space-y-4">
                    <Label className="text-xs uppercase text-muted-foreground tracking-wider">Expense Rates</Label>
                    <div className="space-y-2">
                      <Label htmlFor="billing_rate">Billing Rate (/hr)</Label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                        <Input
                          id="billing_rate"
                          type="number"
                          step="0.01"
                          value={formData.billing_rate}
                          onChange={(e) => setFormData({ ...formData, billing_rate: e.target.value })}
                          className="bg-secondary border-border pl-7"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Payments */}
                  <div className="space-y-4">
                    <Label className="text-xs uppercase text-muted-foreground tracking-wider">Payments</Label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="payment_terms">Terms</Label>
                        <Select
                          value={formData.payment_terms}
                          onValueChange={(value) => setFormData({ ...formData, payment_terms: value })}
                        >
                          <SelectTrigger className="bg-secondary border-border">
                            <SelectValue placeholder="Select terms" />
                          </SelectTrigger>
                          <SelectContent>
                            {PAYMENT_TERMS_OPTIONS.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="account_number">Account No.</Label>
                        <Input
                          id="account_number"
                          value={formData.account_number}
                          onChange={(e) => setFormData({ ...formData, account_number: e.target.value })}
                          className="bg-secondary border-border"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Accounting */}
                  <div className="space-y-4">
                    <Label className="text-xs uppercase text-muted-foreground tracking-wider">Accounting</Label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="default_expense_category_id">Default Expense Category</Label>
                        <Select
                          value={formData.default_expense_category_id}
                          onValueChange={(value) => setFormData({ ...formData, default_expense_category_id: value })}
                        >
                          <SelectTrigger className="bg-secondary border-border">
                            <SelectValue placeholder="Select category" />
                          </SelectTrigger>
                          <SelectContent>
                            {expenseCategories?.map((category) => (
                              <SelectItem key={category.id} value={category.id}>
                                {category.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="opening_balance">Opening Balance</Label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                          <Input
                            id="opening_balance"
                            type="number"
                            step="0.01"
                            value={formData.opening_balance}
                            onChange={(e) => setFormData({ ...formData, opening_balance: e.target.value })}
                            className="bg-secondary border-border pl-7"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Notes */}
                  <div className="space-y-2">
                    <Label htmlFor="notes">Notes</Label>
                    <Textarea
                      id="notes"
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      placeholder="Additional notes about this vendor..."
                      className="bg-secondary border-border min-h-[80px]"
                    />
                  </div>
                </CollapsibleContent>
              </Collapsible>

              <div className="flex justify-end gap-3 pt-4 border-t border-border">
                <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="glow">
                  {editingVendor ? "Save Changes" : "Add Vendor"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <SendOnboardingSearchDialog
          open={isSendOnboardingSearchOpen}
          onOpenChange={setIsSendOnboardingSearchOpen}
          vendors={onboardingList.data || []}
        />

        {onboardingVendor && (
          <SendVendorOnboardingDialog
            open={isOnboardingDialogOpen}
            onOpenChange={(open) => {
              setIsOnboardingDialogOpen(open);
              if (!open) setOnboardingVendor(null);
            }}
            vendorId={onboardingVendor.id}
            vendorName={onboardingVendor.name}
            vendorEmail={onboardingVendor.email}
            vendorPhone={onboardingVendor.phone || ""}
          />
        )}

        <AddVendorChoiceDialog
          open={isChoiceDialogOpen}
          onOpenChange={setIsChoiceDialogOpen}
          onManualEntry={openNewDialog}
          onSendInvite={() => setIsInviteDialogOpen(true)}
        />

        <SendOnboardingInviteDialog
          open={isInviteDialogOpen}
          onOpenChange={setIsInviteDialogOpen}
        />
      </PageLayout>
    </>
  );
};

export default Vendors;
