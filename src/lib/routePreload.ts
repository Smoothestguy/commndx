/**
 * Staff screens and the code file each one needs, so that file can start downloading before the screen is opened
 * (on app start for the address being opened, and when a menu link or a row link is hovered, focused or touched).
 * Worker, customer and agency link pages are deliberately not listed: their loading is unchanged.
 * A screen missing here still works; it just loads when opened, as before.
 */
export const ROUTE_CHUNKS: [pattern: string, load: () => Promise<unknown>][] = [
  ["/projects/:projectId/locations/:locationId", () => import("@/pages/LocationDetail")],
  ["/admin/preview/personnel-portal", () => import("@/pages/admin/PersonnelPortalPreview")],
  ["/admin/preview/vendor-portal", () => import("@/pages/admin/VendorPortalPreview")],
  ["/admin/preview/w9", () => import("@/pages/admin/W9Preview")],
  ["/staffing/form-templates/new", () => import("@/pages/ApplicationFormBuilder")],
  ["/change-orders/:id/edit", () => import("@/pages/EditChangeOrder")],
  ["/estimates/:id/edit", () => import("@/pages/EditEstimate")],
  ["/invoices/:id/edit", () => import("@/pages/EditInvoice")],
  ["/job-orders/:id/edit", () => import("@/pages/EditJobOrder")],
  ["/purchase-orders/:id/edit", () => import("@/pages/EditPurchaseOrder")],
  ["/staffing/form-templates/:id", () => import("@/pages/ApplicationFormBuilder")],
  ["/vendor-bills/:id/edit", () => import("@/pages/EditVendorBill")],
  ["/admin/audit-logs", () => import("@/pages/AuditLogs")],
  ["/admin/contractor-form-builder", () => import("@/pages/admin/ContractorFormBuilder")],
  ["/admin/contractor-submissions", () => import("@/pages/admin/ContractorSubmissions")],
  ["/admin/trash", () => import("@/pages/admin/Trash")],
  ["/change-orders/new", () => import("@/pages/NewChangeOrder")],
  ["/estimates/new", () => import("@/pages/NewEstimate")],
  ["/invoices/new", () => import("@/pages/NewInvoice")],
  ["/invoices/new-from-time", () => import("@/pages/NewTimeEntryInvoice")],
  ["/purchase-orders/new", () => import("@/pages/NewPurchaseOrder")],
  ["/settings/emails", () => import("@/pages/EmailSettings")],
  ["/settings/expense-categories", () => import("@/pages/ExpenseCategories")],
  ["/settings/quickbooks", () => import("@/pages/QuickBooksSettings")],
  ["/staffing/applicants", () => import("@/pages/MasterApplicants")],
  ["/staffing/duplicates", () => import("@/pages/Duplicates")],
  ["/staffing/form-templates", () => import("@/pages/ApplicationFormTemplates")],
  ["/staffing/map", () => import("@/pages/StaffingMapView")],
  ["/vendor-bills/new", () => import("@/pages/NewVendorBill")],
  ["/badge-templates/:id", () => import("@/pages/BadgeTemplateEditor")],
  ["/change-orders/:id", () => import("@/pages/ChangeOrderDetail")],
  ["/customers/:id", () => import("@/pages/CustomerDetail")],
  ["/estimates/:id", () => import("@/pages/EstimateDetail")],
  ["/events/:campId", () => import("@/pages/EventManager")],
  ["/field/:projectId", () => import("@/pages/FieldMode")],
  ["/invoices/:id", () => import("@/pages/InvoiceDetail")],
  ["/job-orders/:id", () => import("@/pages/JobOrderDetail")],
  ["/personnel/onboarding-review", () => import("@/pages/OnboardingReview")],
  ["/personnel/:id", () => import("@/pages/PersonnelDetail")],
  ["/projects/:id", () => import("@/pages/ProjectDetail")],
  ["/purchase-orders/:id", () => import("@/pages/PurchaseOrderDetail")],
  ["/vendor-bills/:id", () => import("@/pages/VendorBillDetail")],
  ["/vendors/:id", () => import("@/pages/VendorDetail")],
  ["/", () => import("@/pages/Index")],
  ["/activity-history", () => import("@/pages/ActivityHistory")],
  ["/ai-dev", () => import("@/pages/admin/AiDevAssistant")],
  ["/approvals", () => import("@/pages/Approvals")],
  ["/badge-templates", () => import("@/pages/BadgeTemplates")],
  ["/completion-reviews", () => import("@/pages/CompletionReviews")],
  ["/customers", () => import("@/pages/Customers")],
  ["/document-center", () => import("@/pages/DocumentCenter")],
  ["/estimates", () => import("@/pages/Estimates")],
  ["/events", () => import("@/pages/EventManager")],
  ["/field", () => import("@/pages/FieldHome")],
  ["/invoices", () => import("@/pages/Invoices")],
  ["/jobs", () => import("@/pages/Jobs")],
  ["/locations", () => import("@/pages/Locations")],
  ["/messages", () => import("@/pages/Messages")],
  ["/network-map-demo", () => import("@/pages/NetworkMapDemo")],
  ["/notifications", () => import("@/pages/AdminNotifications")],
  ["/overhead-analysis", () => import("@/pages/OverheadAnalysis")],
  ["/permissions", () => import("@/pages/PermissionsManagement")],
  ["/personnel", () => import("@/pages/Personnel")],
  ["/products", () => import("@/pages/Products")],
  ["/project-assignments", () => import("@/pages/ProjectAssignments")],
  ["/projects", () => import("@/pages/Projects")],
  ["/purchase-orders", () => import("@/pages/PurchaseOrders")],
  ["/reimbursements", () => import("@/pages/Reimbursements")],
  ["/reports", () => import("@/pages/Reports")],
  ["/sales", () => import("@/pages/Sales")],
  ["/session-history", () => import("@/pages/SessionHistory")],
  ["/settings", () => import("@/pages/Settings")],
  ["/team-timesheet", () => import("@/pages/TeamTimesheet")],
  ["/time-tracking", () => import("@/pages/TimeTracking")],
  ["/usa-network-map-demo", () => import("@/pages/USANetworkMapDemo")],
  ["/user-management", () => import("@/pages/UserManagement")],
  ["/vendor-bills", () => import("@/pages/VendorBills")],
  ["/vendors", () => import("@/pages/Vendors")],
];

const started = new Set<string>();
const toRegex = (pattern: string) => new RegExp("^" + pattern.replace(/:[^/]+/g, "[^/]+") + "/?$");
const TABLE = ROUTE_CHUNKS.map(([pattern, load]) => ({ pattern, load, re: toRegex(pattern) }));

/** The table entry for an address, most specific first ("/personnel/new" before "/personnel/:id"). */
export function matchRouteChunk(pathname: string) {
  const path = pathname.split(/[?#]/)[0];
  return TABLE.find((r) => r.re.test(path)) ?? null;
}

/** Starts downloading the code for an address once; failures are ignored (the screen loads it again when opened). */
export function preloadRoute(pathname: string) {
  const hit = matchRouteChunk(pathname);
  if (!hit || started.has(hit.pattern)) return;
  started.add(hit.pattern);
  hit.load().catch(() => started.delete(hit.pattern));
}

/** One listener for the whole staff app: any in-app link that is hovered, focused or touched preloads its screen. */
export function installLinkPreload(doc: Document = document) {
  const onIntent = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.target === "_blank" || a.origin !== window.location.origin) return;
    preloadRoute(a.pathname);
  };
  doc.addEventListener("pointerover", onIntent, { passive: true });
  doc.addEventListener("focusin", onIntent, { passive: true });
  doc.addEventListener("touchstart", onIntent, { passive: true });
  return () => {
    doc.removeEventListener("pointerover", onIntent);
    doc.removeEventListener("focusin", onIntent);
    doc.removeEventListener("touchstart", onIntent);
  };
}
