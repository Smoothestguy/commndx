import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { VERSION_CHECK_MS, entryScriptOf, isNewVersion } from "@/lib/appVersion";

// Worker, customer and agency link pages never show this bar (the punch page has its own update handling).
const PUBLIC_PREFIXES = ["/auth", "/apply", "/punch", "/kiosk", "/i/", "/confirm", "/arrive", "/join", "/customer/", "/agency/", "/sign/", "/timesheet-sign", "/catchup", "/quick-apply", "/onboard", "/work", "/photo", "/profile/", "/register", "/legal"];

const currentEntry = () => document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute("src") ?? null;

/** Signed-in staff only: checks every few minutes and when the tab is looked at again; reloads only when tapped. */
export function NewVersionBar() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [ready, setReady] = useState(false);
  const active = !!user && !PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));

  useEffect(() => {
    const mine = currentEntry();
    if (!active || !mine || ready) return;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/index.html?v=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        if (!stopped && isNewVersion(mine, entryScriptOf(await res.text()))) setReady(true);
      } catch { /* offline: try again later */ }
    };
    const timer = setInterval(check, VERSION_CHECK_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onVisible); };
  }, [active, ready]);

  if (!active || !ready) return null;
  return (
    <button type="button" onClick={() => window.location.reload()} role="status"
      className="fixed inset-x-0 bottom-0 z-[100] flex min-h-11 w-full items-center justify-center gap-2 bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow"
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}>
      <RefreshCw className="h-4 w-4" aria-hidden />
      New version available – tap to reload
    </button>
  );
}
