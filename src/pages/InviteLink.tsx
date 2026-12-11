import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { supabase } from "@/integrations/supabase/client";
import { FLOW_TEXT } from "@/lib/applyFlow";
import { adoptPublicLang, usePublicLang } from "@/lib/publicLang";

/**
 * Short personal invite link from a text (fairfieldrg.com/i/<code>). It only finds the job the link is for and
 * hands the code to the apply page. Nothing about the person is loaded here, and the apply page shows only the
 * job and "Continue as •••-1234" until the code sent to that phone is entered.
 */
export default function InviteLink() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const { lang } = usePublicLang();
  const t = FLOW_TEXT[lang];

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!code || !/^[A-Za-z0-9]{8}$/.test(code)) { setFailed(true); return; }
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("invite-link", { body: { action: "resolve", code } });
        // The text's own language is the default (it says nothing about who the person is).
        adoptPublicLang(data?.language);
        if (error || !data?.posting_token) { setFailed(true); return; }
        navigate(`/apply/${data.posting_token}?ic=${code}`, { replace: true });
      } catch { setFailed(true); }
    })();
  }, [code, navigate]);

  return (
    <>
    {/* Link previews for a personal link are the same generic card for everyone: never a name. */}
    <SEO title={lang === "es" ? "Fairfield Response Group está contratando" : "Fairfield Response Group is hiring"} description={lang === "es" ? "Trabajo nuevo con Fairfield Response Group. Toca para ver el trabajo y aplicar." : "New work with Fairfield Response Group. Tap to see the job and apply."} image="https://fairfieldrg.com/__l5e/assets-v1/de577c03-f7db-4d47-80d3-3c68f68c11e1/job-site-share-1200x630.jpg" noIndex />
    <main lang={lang} className="flex min-h-screen items-center justify-center bg-background p-6 text-center text-foreground">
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
    </>
  );
}
