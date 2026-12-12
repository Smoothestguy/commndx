import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { rememberOAuthReturn } from "@/lib/oauth-return-path";

type Details = { client?: { name?: string | null } | null; redirect_uri?: string | null; scope?: string | null; redirect_url?: string | null; redirect_to?: string | null };
type Result<T> = Promise<{ data: T | null; error: { message: string } | null }>;
// The installed client types may not list these beta methods yet.
const oauth = (supabase.auth as unknown as { oauth: {
  getAuthorizationDetails(id: string): Result<Details>;
  approveAuthorization(id: string): Result<Details>;
  denyAuthorization(id: string): Result<Details>;
} }).oauth;

const SCOPES: Record<string, string> = { openid: "Confirm who you are", profile: "Share your basic profile", email: "Share your email address" };
const hostOf = (url?: string | null) => { try { return url ? new URL(url).host : ""; } catch { return ""; } };

export default function OAuthConsent() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const authorizationId = params.get("authorization_id") ?? "";
  const [details, setDetails] = useState<Details | null>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!authorizationId) return setError("This connection link is missing its request. Start again from the assistant.");
      const { data: sess } = await supabase.auth.getSession();
      if (!active) return;
      if (!sess.session) {
        rememberOAuthReturn(window.location.pathname + window.location.search);
        navigate("/auth", { replace: true });
        return;
      }
      setEmail(sess.session.user.email ?? "");
      try {
        const { data, error } = await oauth.getAuthorizationDetails(authorizationId);
        if (!active) return;
        if (error) return setError("This connection request has expired or is not valid. Start again from the assistant.");
        const immediate = data?.redirect_url ?? data?.redirect_to;
        if (immediate && !data?.client) { window.location.href = immediate; return; }
        setDetails(data ?? {});
      } catch {
        if (active) setError("We couldn't load this connection request. Please try again.");
      }
    })();
    return () => { active = false; };
  }, [authorizationId, navigate]);

  async function decide(approve: boolean) {
    setBusy(approve ? "approve" : "deny");
    setError(null);
    try {
      const { data, error } = approve ? await oauth.approveAuthorization(authorizationId) : await oauth.denyAuthorization(authorizationId);
      const target = data?.redirect_url ?? data?.redirect_to;
      if (error || !target) { setBusy(null); return setError(approve ? "We couldn't approve the connection. Please try again." : "We couldn't cancel the connection. Please try again."); }
      window.location.href = target;
    } catch {
      setBusy(null);
      setError("Something went wrong. Please try again.");
    }
  }

  async function switchAccount() {
    rememberOAuthReturn(window.location.pathname + window.location.search);
    await supabase.auth.signOut();
    navigate("/auth", { replace: true });
  }

  const client = details?.client?.name || "An assistant";
  const host = hostOf(details?.redirect_uri);
  const scopes = (details?.scope ?? "").split(/\s+/).filter(Boolean);

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-lg border bg-card p-6 space-y-4 text-card-foreground">
        {!details && !error && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
        {error && !details && <p role="alert" className="text-sm">{error}</p>}
        {details && (
          <>
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-6 w-6 shrink-0 text-primary" />
              <div>
                <h1 className="text-lg font-semibold">Connect {client} to Command X</h1>
                {host && <p className="text-xs text-muted-foreground break-all">Returns to {host}</p>}
              </div>
            </div>
            <p className="text-sm">This lets {client} use this app as you. It will be able to read projects, sites and site rosters you can already see.</p>
            {scopes.length > 0 && (
              <ul className="text-sm list-disc pl-5 space-y-1">
                {scopes.map((s) => <li key={s}>{SCOPES[s] ?? `Additional permission requested: ${s}`}</li>)}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">This does not bypass this app's permissions. No pay, rates or contact details are shared.</p>
            <div className="rounded-md bg-muted px-3 py-2 text-xs flex items-center justify-between gap-2">
              <span className="break-all">Signed in as {email || "your account"}</span>
              <button type="button" className="underline shrink-0" onClick={switchAccount} disabled={!!busy}>Switch account</button>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              <Button variant="outline" disabled={!!busy} onClick={() => decide(false)}>{busy === "deny" && <Loader2 className="h-4 w-4 animate-spin" />}Cancel connection</Button>
              <Button disabled={!!busy} onClick={() => decide(true)}>{busy === "approve" && <Loader2 className="h-4 w-4 animate-spin" />}Approve</Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
