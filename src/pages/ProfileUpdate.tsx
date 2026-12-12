import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Card, CardContent } from "@/components/ui/card";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { FinishProfilePanel } from "@/components/profile/FinishProfilePanel";
import { usePublicLang } from "@/lib/publicLang";
import { LinkGate } from "@/components/link/LinkGate";
import { isLocked } from "@/lib/linkGate";
import { CompanyTextLink } from "@/components/contact/TextUs";
import { PROFILE_TEXT } from "@/lib/profileGaps";
import { fetchProfileGaps } from "@/lib/profileUpdateApi";
import { AgencyWorkerExtras } from "@/components/profile/AgencyWorkerExtras";
import { AgencyWorkerForm } from "@/components/profile/AgencyWorkerForm";
import { FORM_TEXT, finePrint } from "@/lib/agencyWorkerForm";

// Public page behind the personal link staff text with "Request profile update". No sign-in: the token is the
// key (stored hashed, expires after 14 days). It shows only what this one person's profile is missing.
export default function ProfileUpdate() {
  const { token = "" } = useParams<{ token: string }>();
  const { lang, setLang } = usePublicLang();
  const qc = useQueryClient();
  const t = PROFILE_TEXT[lang];
  // Same cache key as the panel, so the card and this page read one result.
  const q = useQuery({ queryKey: ["profile-gaps", token], enabled: token.length >= 20, retry: false, staleTime: 60_000, queryFn: () => fetchProfileGaps({ token }) });
  const phone = <CompanyTextLink />;
  // A staffing agency's worker: the agency's own form. Only its name and logo show; Fairfield is footer fine print.
  const brand = q.data?.brand ?? null;

  return (
    <>
      <SEO title={brand ? FORM_TEXT[lang].title : t.pageTitle} description={brand ? FORM_TEXT[lang].title : lang === "es" ? "Actualiza tu perfil de Fairfield Response Group." : "Update your Fairfield Response Group profile."} noIndex />
      <main lang={lang} className="min-h-screen bg-background px-4 py-6">
        <AutoSpanish />
        <div className="mx-auto max-w-md space-y-4">
          <header className="flex items-center justify-between gap-3">
            {q.data?.brand ? (
              <div className="flex min-w-0 items-center gap-3" data-testid="agency-brand">
                {q.data.brand.logo_url && <img src={q.data.brand.logo_url} alt="" className="h-11 w-11 shrink-0 rounded bg-white object-contain p-0.5" />}
                <p className="min-w-0 break-words text-base font-semibold leading-tight">{q.data.brand.name}</p>
              </div>
            ) : <p className="text-sm font-semibold">Fairfield Response Group</p>}
            <ApplyLanguageToggle lang={lang} onChange={setLang} />
          </header>
          {q.isLoading ? (
            <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          ) : q.isError || !q.data ? (
            <Card><CardContent className="space-y-2 p-5 text-center" data-testid="profile-unavailable">
              <h1 className="text-lg font-semibold">{t.linkGone}</h1>
              <p className="text-sm text-muted-foreground">{t.linkGoneSub}</p>
            </CardContent></Card>
          ) : isLocked(q.data) ? (
            // A forwarded link shows nothing about the person: one button sends a code to the number on file.
            <Card><CardContent className="space-y-4 p-5" data-testid="profile-locked">
              <h1 className="text-xl font-semibold leading-tight">{t.pageTitle}</h1>
              <LinkGate kind="profile" token={token} lang={lang} lock={q.data} onVerified={() => { void qc.invalidateQueries({ queryKey: ["profile-gaps", token] }); }} />
            </CardContent></Card>
          ) : brand && q.data.form && q.data.extras ? (
            <AgencyWorkerForm auth={{ token }} lang={lang} agency={brand.name} initial={q.data.form} initialExtras={q.data.extras} />
          ) : (
            <>
              <h1 className="text-xl font-semibold leading-tight" data-testid="profile-greeting">{q.data.first_name ? t.hi(q.data.first_name) : t.pageTitle}</h1>
              {q.data.gaps.length === 0 && q.data.extras ? null : q.data.gaps.length === 0 ? (
                <Card><CardContent className="space-y-2 p-5 text-center" data-testid="profile-complete">
                  <CheckCircle2 aria-hidden className="mx-auto h-8 w-8 text-emerald-400" />
                  <h2 className="text-lg font-semibold">{t.doneTitle}</h2>
                  <p className="text-sm text-muted-foreground">{t.doneSub}</p>
                </CardContent></Card>
              ) : (
                <FinishProfilePanel auth={{ token }} cacheKey={token} lang={lang} />
              )}
              {q.data.extras && <AgencyWorkerExtras auth={{ token }} lang={lang} initial={q.data.extras} />}
            </>
          )}
          {brand ? (
            <footer className="space-y-1 pb-4 text-center text-xs text-muted-foreground" data-testid="agency-footer">
              <p>{FORM_TEXT[lang].help} {phone}</p>
              <p>{finePrint(lang)}</p>
            </footer>
          ) : <p className="pb-4 text-center text-xs text-muted-foreground">{lang === "es" ? "¿Preguntas? Envíanos un mensaje al" : "Questions? Text us at"} {phone}</p>}
        </div>
      </main>
    </>
  );
}
