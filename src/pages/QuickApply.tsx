import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { FLOW_TEXT } from "@/lib/applyFlow";
import { usePublicLang } from "@/lib/publicLang";

/**
 * Older personal quick-apply link (/quick-apply/<token>). It used to show the person's name, contact details and
 * photo to anyone holding the link. It now only finds the job and continues on the apply page, where nothing
 * about the person appears until the code sent to their phone is entered ("Continue as •••-1234").
 */
export default function QuickApply() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { lang } = usePublicLang();
  const t = FLOW_TEXT[lang];
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token) { setFailed(true); return; }
    let active = true;
    (async () => {
      const { data, error } = await supabase.rpc("get_quick_apply_invite", { _token: token });
      const info = data as { valid?: boolean; used?: boolean; public_token?: string } | null;
      if (!active) return;
      if (error || !info?.public_token) { setFailed(true); return; }
      // A used or expired link simply opens the job; a live one adds the personal step.
      navigate(info.valid && !info.used ? `/apply/${info.public_token}?inv=${encodeURIComponent(token)}` : `/apply/${info.public_token}`, { replace: true });
    })();
    return () => { active = false; };
  }, [token, navigate]);

  return (
    <main lang={lang} className="flex min-h-screen items-center justify-center bg-background p-6 text-center text-foreground">
      {failed ? (
        <div className="max-w-sm space-y-3" data-testid="quick-apply-failed">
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
