import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { LinkGate } from "@/components/link/LinkGate";
import { COMPANY_PHONE } from "@/lib/applyPage";
import { usePublicLang } from "@/lib/publicLang";
import type { LinkKind, LinkLock } from "@/lib/linkGate";

interface Props {
  kind: LinkKind;
  token: string;
  lock: LinkLock;
  title: { en: string; es: string };
  /** Job facts only (never anything about the person). */
  summary?: ReactNode;
  onVerified: () => void;
}

/** Whole-page code step for personal links whose page shows nothing until the person is verified. */
export function LinkGateScreen({ kind, token, lock, title, summary, onVerified }: Props) {
  const { lang, setLang } = usePublicLang();
  return (
    <main lang={lang} className="min-h-screen bg-background px-4 py-6 text-foreground">
        <AutoSpanish />
      <div className="mx-auto max-w-md space-y-4">
        <header className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">Fairfield Response Group</p>
          <ApplyLanguageToggle lang={lang} onChange={setLang} />
        </header>
        <Card><CardContent className="space-y-4 p-5" data-testid="link-gate-screen">
          <h1 className="text-xl font-semibold leading-tight">{title[lang]}</h1>
          {summary}
          <LinkGate kind={kind} token={token} lang={lang} lock={lock} onVerified={onVerified} />
        </CardContent></Card>
        <p className="pb-4 text-center text-xs text-muted-foreground">
          {lang === "es" ? "¿Preguntas? Llama al" : "Questions? Call"}{" "}
          <a className="font-medium underline underline-offset-2" href={`tel:+1${COMPANY_PHONE.replace(/\D/g, "")}`}>{COMPANY_PHONE}</a>
        </p>
      </div>
    </main>
  );
}
