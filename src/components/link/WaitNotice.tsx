import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { TextUs } from "@/components/contact/TextUs";
import { useCompanyContact } from "@/lib/companyContact";
import { usePublicLang } from "@/lib/publicLang";
import { WAIT_TITLE, waitText } from "@/lib/attemptWords";

/** True when a link endpoint answered "too many opens": the page shows only this notice. */
export const isWait = (v: unknown): v is { wait: true; minutes?: number } => !!v && typeof v === "object" && (v as { wait?: unknown }).wait === true;

/** The short "Please wait" card shown when a personal link was opened too many times in an hour. */
export function WaitNotice({ lang, minutes }: { lang: "en" | "es"; minutes?: number }) {
  const contact = useCompanyContact();
  return (
    <Card><CardContent className="space-y-3 p-5 text-center" data-testid="link-wait" role="alert">
      <Clock aria-hidden className="mx-auto h-8 w-8 text-muted-foreground" />
      <h1 className="text-xl font-semibold leading-tight">{WAIT_TITLE[lang]}</h1>
      <p className="text-sm text-muted-foreground">{waitText(lang, minutes, contact.display)}</p>
    </CardContent></Card>
  );
}

/** Whole-page version for links whose page has no shell of its own before the person is known. */
export function WaitScreen({ minutes }: { minutes?: number }) {
  const { lang, setLang } = usePublicLang();
  return (
    <main lang={lang} className="min-h-screen bg-background px-4 py-6 text-foreground">
      <AutoSpanish />
      <div className="mx-auto max-w-md space-y-4">
        <header className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">Fairfield Response Group</p>
          <ApplyLanguageToggle lang={lang} onChange={setLang} />
        </header>
        <WaitNotice lang={lang} minutes={minutes} />
        <p className="pb-4 text-center text-xs text-muted-foreground"><TextUs lang={lang} /></p>
      </div>
    </main>
  );
}
