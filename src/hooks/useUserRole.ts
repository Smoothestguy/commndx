import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];

// Timeout wrapper that PRESERVES the underlying error instead of masking it as a timeout.
// If the query resolves (even with an error payload) we always return that. The timeout is
// only used as a last-resort fallback for a truly hung network request.
const withTimeout = <T>(
  queryBuilder: PromiseLike<T>,
  ms: number
): Promise<{ value: T | null; timedOut: boolean; error: unknown | null }> => {
  const promise = Promise.resolve(queryBuilder).then(
    (value) => ({ value, timedOut: false, error: null as unknown | null }),
    (error) => ({ value: null as T | null, timedOut: false, error })
  );
  const timeout = new Promise<{ value: T | null; timedOut: boolean; error: unknown | null }>(
    (resolve) =>
      setTimeout(
        () => resolve({ value: null, timedOut: true, error: new Error(`Query timed out after ${ms}ms`) }),
        ms
      )
  );
  return Promise.race([promise, timeout]);
};

interface RoleQueryResult {
  data: { role: AppRole } | null;
  error: { code?: string; message?: string } | null;
}

interface IdQueryResult {
  data: { id: string } | null;
  error: { message?: string } | null;
}

const ROLE_CACHE_PREFIX = "cx:navRole:";
/** Last-known role, for instant menu rendering only. Never use for access decisions. */
export const readCachedNavRole = (userId?: string | null): AppRole | null => {
  if (!userId) return null;
  try { return (localStorage.getItem(ROLE_CACHE_PREFIX + userId) as AppRole | null) || null; } catch { return null; }
};

type Wrapped = { value: unknown; timedOut: boolean; error: unknown | null };
const ROLE_LOOKUP_TTL_MS = 30_000;
const roleLookups = new Map<string, { at: number; promise: Promise<[Wrapped, Wrapped, Wrapped]> }>();
/**
 * The three role lookups, shared by every component that asks within a short window. A list that renders one
 * role-aware control per row (1,000+ application cards on a phone) used to start three requests per row and
 * freeze the page. A failed or timed-out lookup is never kept, so the next caller asks again.
 */
function loadRoleLookups(userId: string, timeoutMs: number): Promise<[Wrapped, Wrapped, Wrapped]> {
  const hit = roleLookups.get(userId);
  if (hit && Date.now() - hit.at < ROLE_LOOKUP_TTL_MS) return hit.promise;
  const promise = Promise.all([
    withTimeout(supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(), timeoutMs),
    withTimeout(supabase.from("vendors").select("id").eq("user_id", userId).maybeSingle(), timeoutMs),
    withTimeout(supabase.from("personnel").select("id").eq("user_id", userId).maybeSingle(), timeoutMs),
  ]) as Promise<[Wrapped, Wrapped, Wrapped]>;
  const entry = { at: Date.now(), promise };
  roleLookups.set(userId, entry);
  void promise.then((res) => {
    const failed = res.some((r) => r.timedOut || r.error || (r.value as { error?: { code?: string } } | null)?.error);
    if (failed && roleLookups.get(userId) === entry) roleLookups.delete(userId);
  });
  return promise;
}

export function useUserRole() {
  const { user, loading: authLoading } = useAuth();
  const [role, setRole] = useState<AppRole | null>(null);
  const [isVendor, setIsVendor] = useState(false);
  const [isPersonnel, setIsPersonnel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let mounted = true;

    if (authLoading) {
      return;
    }

    async function fetchUserRole() {
      if (!user) {
        setRole(null);
        setIsVendor(false);
        setIsPersonnel(false);
        setHasError(false);
        setLoading(false);
        return;
      }

      // Longer ceiling so slow-but-successful queries aren't nuked at 5s.
      const TIMEOUT_MS = 15000;
      let sawError = false;

      const [roleWrapped, vendorWrapped, personnelWrapped] = await loadRoleLookups(user.id, TIMEOUT_MS);

      if (!mounted) return;

      // Role
      const roleRes = roleWrapped.value as RoleQueryResult | null;
      if (roleWrapped.timedOut) {
        console.error("[useUserRole] user_roles query timed out", roleWrapped.error);
        sawError = true;
      } else if (roleRes?.error && roleRes.error.code !== "PGRST116") {
        console.error("[useUserRole] user_roles query error:", roleRes.error);
        sawError = true;
      }
      setRole(roleRes?.data?.role ?? null);
      if (!roleWrapped.timedOut && !roleRes?.error) {
        try {
          const key = ROLE_CACHE_PREFIX + user.id;
          if (roleRes?.data?.role) localStorage.setItem(key, roleRes.data.role); else localStorage.removeItem(key);
        } catch { /* storage unavailable */ }
      }

      // Vendor
      const vendorRes = vendorWrapped.value as IdQueryResult | null;
      if (vendorWrapped.timedOut) {
        console.error("[useUserRole] vendors query timed out", vendorWrapped.error);
        sawError = true;
      } else if (vendorRes?.error) {
        console.error("[useUserRole] vendors query error:", vendorRes.error);
        sawError = true;
      }
      setIsVendor(!!vendorRes?.data);

      // Personnel
      const personnelRes = personnelWrapped.value as IdQueryResult | null;
      if (personnelWrapped.timedOut) {
        console.error("[useUserRole] personnel query timed out", personnelWrapped.error);
        sawError = true;
      } else if (personnelRes?.error) {
        console.error("[useUserRole] personnel query error:", personnelRes.error);
        sawError = true;
      }
      setIsPersonnel(!!personnelRes?.data);

      setHasError(sawError);
      setLoading(false);
    }

    fetchUserRole();

    return () => {
      mounted = false;
    };
  }, [user, authLoading]);

  return {
    role,
    loading,
    hasError,
    isAdmin: role === "admin",
    isManager: role === "manager",
    isUser: role === "user",
    isAccounting: role === "accounting",
    isCustomerOps: role === "customer_ops",
    isPersonnel,
    isVendor,
  };
}
