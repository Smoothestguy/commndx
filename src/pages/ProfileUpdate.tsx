import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Card, CardContent } from "@/components/ui/card";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { FinishProfilePanel } from "@/components/profile/FinishProfilePanel";
import { APPLY_LANG_KEY, initialApplyLang } from "@/lib/applyFlow";
import { COMPANY_PHONE, type ApplyLang } from "@/lib/applyPage";
import { PROFILE_TEXT } from "@/lib/profileGaps";
import { fetchProfileGaps } from "@/lib/profileUpdateApi";

// Public page behind the personal link staff text with "Request profile update". No sign-in: the token is the
// key (stored hashed, expires after 14 days). It shows only what this one person's profile is missing.
export default function ProfileUpdate() {
  const { token = "" } = useParams<{ token: string }>();
  const [lang, setLang] = useState<ApplyLang>(() => { try { return initialApplyLang(localStorage.getItem(APPLY_LANG_KEY), navigator.language); } catch { return "en"; } });
  const t = PROFILE_TEXT[lang];
  useEffect(() => { const prev = document.documentElement.lang; document.documentElement.lang = lang; return () => { document.documentElement.lang = prev; }; }, [lang]);
  // Same cache key as the panel, so the card and this page read one result.
  const q = useQuery({ queryKey: ["profile-gaps", token], enabled: token.length >= 20, retry: false, staleTime: 60_000, queryFn: () => fetchProfileGaps({ token }) });
  const phone = <a className="font-medium underline underline-offset-2" href={`tel:+1${COMPANY_PHONE.replace(/\D/g, "")}`}>{COMPANY_PHONE}</a>;

  return (
    <>
      <SEO title={t.pageTitle} description="Update your Fairfield Response Group profile." noIndex />
      <main lang={lang} className="min-h-screen bg-background px-4 py-6">
        <div className="mx-auto max-w-md space-y-4">
          <header className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">Fairfield Response Group</p>
            <ApplyLanguageToggle lang={lang} onChange={(l) => { setLang(l); try { localStorage.setItem(APPLY_LANG_KEY, l); } catch { /* storage unavailable */ } }} />
          </header>
          {q.isLoading ? (
            <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          ) : q.isError || !q.data ? (
            <Card><CardContent className="space-y-2 p-5 text-center" data-testid="profile-unavailable">
              <h1 className="text-lg font-semibold">{t.linkGone}</h1>
              <p className="text-sm text-muted-foreground">{t.linkGoneSub}</p>
            </CardContent></Card>
          ) : (
            <>
              <h1 className="text-xl font-semibold leading-tight" data-testid="profile-greeting">{q.data.first_name ? t.hi(q.data.first_name) : t.pageTitle}</h1>
              {q.data.gaps.length === 0 ? (
                <Card><CardContent className="space-y-2 p-5 text-center" data-testid="profile-complete">
                  <CheckCircle2 aria-hidden className="mx-auto h-8 w-8 text-emerald-400" />
                  <h2 className="text-lg font-semibold">{t.doneTitle}</h2>
                  <p className="text-sm text-muted-foreground">{t.doneSub}</p>
                </CardContent></Card>
              ) : (
                <FinishProfilePanel auth={{ token }} cacheKey={token} lang={lang} />
              )}
            </>
          )}
          <p className="pb-4 text-center text-xs text-muted-foreground">{lang === "es" ? "¿Preguntas? Llama al" : "Questions? Call"} {phone}</p>
        </div>
      </main>
    </>
  );
}
