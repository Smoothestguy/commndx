import { ReactNode } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { fieldPhoneHomeAllowed } from "@/lib/mobileOperations";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { Loader2 } from "lucide-react";

export const ProtectedRoute = ({ children }: { children: ReactNode }) => {
  const mobile=useIsMobile(),location=useLocation();
  const { user, loading: authLoading } = useAuth();
  const { isPersonnel, isVendor, isAdmin, isManager, isUser, isCustomerOps, role, loading: roleLoading, hasError, navRole, retry } = useUserRole();

  if (authLoading || roleLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  // The role lookup failed (backend not answering): we do not know who this is yet. Never redirect on a guess
  // (an admin linked to a worker record was being sent to the worker portal). Pages still enforce access server-side.
  if (hasError) {
    // Layout only: keep the staff screen for someone last known as staff; anyone else waits on a neutral screen.
    if (navRole && navRole !== "customer_ops" && navRole !== "personnel" && navRole !== "vendor") return <>{children}</>;
    return (
      <div role="alert" className="flex h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">We can't reach the server right now. Trying again…</p>
        <button type="button" className="min-h-11 rounded px-3 text-primary underline" onClick={retry}>Retry</button>
      </div>
    );
  }

  // Customer Ops accounts live only in their customer-scoped workspace.
  if (isCustomerOps) {
    return location.pathname === "/customer-ops" ? <>{children}</> : <Navigate to="/customer-ops" replace />;
  }
  if (location.pathname === "/customer-ops" && !hasError) {
    return <Navigate to="/" replace />;
  }

  // Allow admins and managers to access main dashboard even if linked to personnel/vendor
  const hasAdminAccess = isAdmin || isManager;

  // Staffing agency portal accounts (vendor role without a vendor record of their own) live only in the agency portal.
  if (role === "vendor" && !isVendor && !isPersonnel) {
    return <Navigate to="/vendor/agency" replace />;
  }

  // Redirect personnel users to the portal (unless they have admin/manager role)
  if (isPersonnel && !hasAdminAccess && !fieldPhoneHomeAllowed(role,mobile,location.pathname)) {
    return <Navigate to="/portal" replace />;
  }

  // Redirect vendor users to vendor portal (unless they have admin/manager role)
  if (isVendor && !hasAdminAccess) {
    return <Navigate to="/vendor" replace />;
  }

  // Check if user is authorized (has a valid role or is personnel/vendor)
  const isAuthorized = hasAdminAccess || isUser || isPersonnel || isVendor || role !== null;

  // Only redirect to /unauthorized on a CONFIRMED lack of permissions.
  // If role/vendor/personnel lookups errored, let the user through and let
  // downstream pages surface the real error instead of a false "unauthorized".
  if (!isAuthorized && !hasError) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
};
