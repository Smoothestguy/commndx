import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { sharedRequest } from "@/lib/sharedRequest";

/**
 * Shared hook to check if user has access to session tracking features.
 * Access is granted to admins, managers, or users with user_management permission.
 * The role comes from the shared role lookup (no request of its own); the permission is asked only for other roles.
 */
export function useSessionAccess() {
  const { user } = useAuth();
  const { isAdmin, isManager, loading: roleLoading, hasError } = useUserRole();
  const [permitted, setPermitted] = useState<boolean | null>(null);
  const byRole = isAdmin || isManager;
  const userId = user?.id ?? null;

  useEffect(() => {
    setPermitted(null);
    if (!userId || roleLoading || hasError || byRole) return;
    let isMounted = true;
    sharedRequest(`session-access:${userId}`, 10 * 60_000, () =>
      supabase.from("user_permissions").select("can_view").eq("user_id", userId).eq("module", "user_management").maybeSingle())
      .then(({ data }) => { if (isMounted) setPermitted(data?.can_view === true); })
      .catch((e) => { console.error("Error checking session access:", e); if (isMounted) setPermitted(false); });
    return () => { isMounted = false; };
  }, [userId, roleLoading, hasError, byRole]);

  if (!userId) return { hasAccess: false, isChecking: false };
  if (byRole) return { hasAccess: true, isChecking: false };
  if (roleLoading || hasError) return { hasAccess: false, isChecking: true };
  return { hasAccess: permitted === true, isChecking: permitted === null };
}
