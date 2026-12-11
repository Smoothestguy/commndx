import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { APPLY_LANG_KEY, FLOW_TEXT, initialApplyLang } from "@/lib/applyFlow";

/**
 * Short personal invite link from a text (fairfieldrg.com/i/<code>). It only finds the job the link is for and
 * hands the code to the apply page, which asks the server what the link is still good for. Nothing about the
 * person is loaded here.
 */
export default function InviteLink() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const lang = (() => { try { return initialApplyLang(localStorage.getItem(APPLY_LANG_KEY), navigator.language); } catch { return "en" as const; } })();
  const t = FLOW_TEXT[lang];

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!code || !/^[A-Za-z0-9]{8}$/.test(code)) { setFailed(true); return; }
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("invite-link", { body: { action: "resolve", code } });
        if (error || !data?.posting_token) { setFailed(true); return; }
        navigate(`/apply/${data.posting_token}?ic=${code}`, { replace: true });
      } catch { setFailed(true); }
    })();
  }, [code, navigate]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-center text-foreground">
      {failed ? (
        <div className="max-w-sm space-y-3" data-testid="invite-link-failed">
          <h1 className="text-xl font-semibold">{t.inviteGoneTitle}</h1>
          <p className="text-sm text-muted-foreground">{t.inviteGoneSub}</p>
          <Link to="/work" className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 font-semibold text-primary-foreground">{t.inviteGoneJobs}</Link>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> {t.openingLink}</p>
      )}
    </main>
  );
}
