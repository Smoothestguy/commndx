import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { consentReturnPath, rememberOAuthReturn, takeOAuthReturn } from "@/lib/oauth-return-path";

/** After any sign-in method, sends the person back to the assistant approval page they came from. */
export function OAuthReturn() {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    // "?next=" on the sign-in page is honoured only for the approval page.
    if (pathname === "/auth") {
      const next = new URLSearchParams(search).get("next");
      if (next && consentReturnPath(next)) rememberOAuthReturn(next);
    }
    if (loading || !user || pathname.startsWith("/.lovable/") || pathname === "/auth" || pathname === "/auth/callback") return;
    const target = takeOAuthReturn();
    if (target) navigate(target, { replace: true });
  }, [user, loading, pathname, search, navigate]);
  return null;
}
