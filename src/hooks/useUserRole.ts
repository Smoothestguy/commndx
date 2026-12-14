import { useEffect, useSyncExternalStore } from "react";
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
// Kept for the whole signed-in session: asked once, forgotten on sign-out, on a failed lookup and on Retry.
const ROLE_LOOKUP_TTL_MS = Number.POSITIVE_INFINITY;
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

export interface RoleState { userId: string | null; role: AppRole | null; isVendor: boolean; isPersonnel: boolean; loading: boolean; hasError: boolean }
const IDLE: RoleState = { userId: null, role: null, isVendor: false, isPersonnel: false, loading: true, hasError: false };
const SIGNED_OUT: RoleState = { ...IDLE, loading: false };

/** Reads the three wrapped lookups into one state. `hasError` means the answer is unknown, not "no role". */
export function roleStateFrom(userId: string, [roleWrapped, vendorWrapped, personnelWrapped]: [Wrapped, Wrapped, Wrapped]): RoleState {
  const roleRes = roleWrapped.value as RoleQueryResult | null;
  const vendorRes = vendorWrapped.value as IdQueryResult | null;
  const personnelRes = personnelWrapped.value as IdQueryResult | null;
  const roleFailed = roleWrapped.timedOut || !!roleWrapped.error || !roleRes || (!!roleRes.error && roleRes.error.code !== "PGRST116");
  const vendorFailed = vendorWrapped.timedOut || !!vendorWrapped.error || !vendorRes || !!vendorRes.error;
  const personnelFailed = personnelWrapped.timedOut || !!personnelWrapped.error || !personnelRes || !!personnelRes.error;
  return {
    userId, loading: false, hasError: roleFailed || vendorFailed || personnelFailed,
    role: roleFailed ? null : roleRes?.data?.role ?? null,
    isVendor: !vendorFailed && !!vendorRes?.data, isPersonnel: !personnelFailed && !!personnelRes?.data,
  };
}

/** Wait before the next automatic retry: 2s, 4s, 8s … capped at 30s. */
export const roleRetryDelayMs = (attempt: number) => Math.min(30_000, 2_000 * 2 ** Math.max(0, attempt));

/**
 * What the layout (home, bottom bar, menus) should show. Display only, never access.
 * A failed or unfinished lookup uses the last-known role; with none remembered it stays "unknown",
 * so an admin is never shown the worker home because the backend did not answer.
 */
export function layoutRole(state: Pick<RoleState, "loading" | "hasError" | "role">, cached: AppRole | null): { role: AppRole | null; known: boolean } {
  if (!state.loading && !state.hasError) return { role: state.role, known: true };
  return { role: cached, known: !!cached };
}

// One shared answer for every component, so a retry that succeeds updates the whole screen at once.
let state: RoleState = IDLE;
let attempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;
const listeners = new Set<() => void>();
const emit = (next: RoleState) => { state = next; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => state;

async function load(userId: string, timeoutMs = 15_000) {
  const mine = ++generation;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  const wrapped = await loadRoleLookups(userId, timeoutMs);
  if (mine !== generation) return;
  const next = roleStateFrom(userId, wrapped);
  if (next.hasError) {
    console.error("[useUserRole] role lookup failed; retrying", wrapped.map((w) => w.error ?? (w.value as { error?: unknown } | null)?.error ?? null));
    roleLookups.delete(userId);
    retryTimer = setTimeout(() => void load(userId), roleRetryDelayMs(attempt++));
  } else {
    attempt = 0;
    try {
      const key = ROLE_CACHE_PREFIX + userId;
      if (next.role) localStorage.setItem(key, next.role); else localStorage.removeItem(key);
    } catch { /* storage unavailable */ }
  }
  emit(next);
}

/** Ask again now (Retry button, or the connection came back). */
export function retryUserRole() {
  if (!state.userId) return;
  roleLookups.delete(state.userId);
  attempt = 0;
  void load(state.userId);
}

function setRoleUser(userId: string | null) {
  if (userId === state.userId && (userId === null ? !state.loading : true)) return;
  generation++;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  attempt = 0;
  roleLookups.clear();
  if (!userId) { emit(SIGNED_OUT); return; }
  emit({ ...IDLE, userId });
  void load(userId);
}

if (typeof window !== "undefined") window.addEventListener("online", () => { if (state.hasError) retryUserRole(); });

export function useUserRole() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => { if (!authLoading) setRoleUser(userId); }, [userId, authLoading]);
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  // Before the effect above has run for this user, the shared answer may belong to nobody or to the previous user.
  const s: RoleState = authLoading || current.userId !== userId ? (authLoading || userId ? { ...IDLE, userId } : SIGNED_OUT) : current;
  const { role } = s;
  const nav = layoutRole(s, readCachedNavRole(userId));
  return {
    role,
    loading: s.loading,
    hasError: s.hasError,
    /** Layout only (home, bottom bar, menus). Never use for access. */
    navRole: nav.role,
    /** False while the role is unknown and nothing was remembered: show a neutral screen, never the worker one. */
    navKnown: nav.known,
    retry: retryUserRole,
    isAdmin: role === "admin",
    isManager: role === "manager",
    isUser: role === "user",
    isAccounting: role === "accounting",
    isCustomerOps: role === "customer_ops",
    isPersonnel: s.isPersonnel,
    isVendor: s.isVendor,
  };
}
