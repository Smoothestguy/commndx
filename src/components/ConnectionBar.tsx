import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { Loader2, WifiOff } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { backoffStep, connectionNotice, isConnectionFailure, rememberOutcome, shouldRefetch } from "@/lib/connectionState";

// Worker and customer link pages have their own offline handling and languages.
const PUBLIC_PREFIXES = ["/auth", "/apply", "/punch", "/kiosk", "/i/", "/confirm", "/arrive", "/join", "/customer/", "/agency/", "/sign/", "/timesheet-sign", "/catchup", "/quick-apply", "/onboard", "/work"];

/** Slim bar shown to signed-in staff while the role lookup or on-screen data is failing. Retries on its own with backoff. */
export function ConnectionBar() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { hasError, retry } = useUserRole();
  const { pathname } = useLocation();
  const cache = qc.getQueryCache();
  // Last outcome per query, so a failure stays counted while it is being asked for again.
  const failures = useRef(new WeakMap<object, true>()).current;
  const subscribe = useCallback((l: () => void) => cache.subscribe((e) => { rememberOutcome(failures, e); l(); }), [cache, failures]);
  // A record that does not exist ("no rows") is a final answer, never a connection failure.
  const failed = useSyncExternalStore(
    subscribe,
    () => cache.findAll({ type: "active", predicate: (q) => isConnectionFailure(q, failures.has(q)) }).length,
    () => 0,
  );
  const [busy, setBusy] = useState(false);
  const attempt = useRef(0);
  const notice = PUBLIC_PREFIXES.some((p) => pathname.startsWith(p)) ? null : connectionNotice({ signedIn: !!user, roleError: hasError, failedQueries: failed });

  const again = async () => {
    setBusy(true);
    try {
      if (hasError) retry();
      await qc.refetchQueries({ type: "active", predicate: shouldRefetch });
    } finally { setBusy(false); }
  };
  const againRef = useRef(again); againRef.current = again;

  // Automatic retries for failed data; the role lookup has its own backoff.
  useEffect(() => {
    const step = backoffStep(attempt.current, { failing: !!notice, busy });
    attempt.current = step.attempt;
    if (step.waitMs === null) return;
    const t = setTimeout(() => { attempt.current += 1; void againRef.current(); }, step.waitMs);
    return () => clearTimeout(t);
  }, [notice, failed, busy]);
  // The role came back: load whatever failed while it was away.
  const wasError = useRef(false);
  useEffect(() => { if (wasError.current && !hasError) void againRef.current(); wasError.current = hasError; }, [hasError]);

  if (!notice) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-0 z-[100] flex min-h-9 items-center justify-center gap-2 bg-warning px-3 py-1 text-sm font-medium text-warning-foreground shadow" style={{ paddingTop: "max(0.25rem, env(safe-area-inset-top))" }}>
      {busy || notice === "reconnecting" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <WifiOff className="h-4 w-4" aria-hidden />}
      <span>{notice === "reconnecting" ? "Reconnecting…" : "Some information couldn't load."}</span>
      <button type="button" className="min-h-9 rounded px-2 underline underline-offset-2" onClick={() => void again()} disabled={busy}>Retry</button>
    </div>
  );
}
