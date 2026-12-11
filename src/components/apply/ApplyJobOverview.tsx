import type { CSSProperties, ReactNode } from "react";
import { Calendar, CheckCircle2, ChevronDown, Clock, MapPin, Timer } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { CompanyTextLink } from "@/components/contact/TextUs";
import {
  APPLY_TEXT, heroFacts, jobContent, payLabel, provideChips,
  type ApplyLang, type ApplyPosition, type ApplyTaskOrder,
} from "@/lib/applyPage";

const FACT_ICON: Record<string, ReactNode> = {
  start: <Calendar aria-hidden className="h-4 w-4" />,
  location: <MapPin aria-hidden className="h-4 w-4" />,
  duration: <Timer aria-hidden className="h-4 w-4" />,
  schedule: <Clock aria-hidden className="h-4 w-4" />,
};

/** Company identity (logo, name, "Hiring now") + language toggle above the job. */
export function ApplyBrandHeader({ lang, languageSelector }: { lang: ApplyLang; languageSelector?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <img src="/images/company-logo-sm.webp" alt="" width={130} height={48} className="h-9 w-auto shrink-0 dark:invert" />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold leading-tight text-white">Fairfield Response Group</p>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-black">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-black" />
            {APPLY_TEXT[lang].hiringNow}
          </span>
        </div>
      </div>
      {languageSelector}
    </header>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

interface Props {
  taskOrder: ApplyTaskOrder;
  positions: ApplyPosition[];
  lang: ApplyLang;
  /** Used only when staff wrote no "what will they be doing" text. */
  fallbackDescription?: string | null;
  /** After the applicant starts, only the title and facts stay open; the rest folds under "Job details". */
  compact?: boolean;
  /** Spanish for staff-written text (title, positions, description lines); identity when none is stored. */
  tx?: (text: string) => string;
  className?: string;
  style?: CSSProperties;
}

/** The job at a glance: each fact once, positions with pay (never a headcount), the work as bullets, what is provided, requirements. */
export function ApplyJobOverview({ taskOrder, positions, lang, fallbackDescription, compact, className, style, tx = (s) => s }: Props) {
  const t = APPLY_TEXT[lang];
  const facts = heroFacts(taskOrder, positions, lang);
  const { bullets, requirements } = jobContent(taskOrder, lang);
  const provide = provideChips(taskOrder, lang);
  const factList = facts.length > 0 && (
    <ul className="flex flex-wrap gap-2" data-testid="apply-facts">
      {facts.map((f) => (
        <li key={f.key} data-fact={f.key} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-sm font-medium text-secondary-foreground">
          {FACT_ICON[f.key]} {f.key === "duration" ? tx(f.label) : f.label}
        </li>
      ))}
    </ul>
  );
  const details = (
    <>
      {positions.length > 0 && (
        <Section title={t.positions}>
          <ul className="divide-y rounded-md border" data-testid="apply-positions">
            {positions.map((p, i) => (
              <li key={p.id ?? i} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <p className="min-w-0 break-words font-medium">{tx(p.position_label)}</p>
                <p className={cn("shrink-0 text-right", p.advertised_pay_rate == null ? "text-xs text-muted-foreground" : "text-base font-semibold")}>
                  {payLabel(p, lang)}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {(bullets.length > 0 || fallbackDescription) && (
        <Section title={t.theJob}>
          {bullets.length > 0 ? (
            <ul className="space-y-1.5 text-sm" data-testid="apply-job">
              {bullets.map((b, i) => (
                <li key={i} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" /><span>{tx(b)}</span></li>
              ))}
            </ul>
          ) : (
            <p className="whitespace-pre-wrap text-sm">{String(fallbackDescription ?? "").split(/\n+/).map(tx).join("\n")}</p>
          )}
        </Section>
      )}
      <Section title={t.provide}>
        <ul className="flex flex-wrap gap-2" data-testid="apply-provide">
          {provide.map((c) => (
            <li key={c} className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm">
              <CheckCircle2 aria-hidden className="h-3.5 w-3.5 text-primary" /> {c}
            </li>
          ))}
        </ul>
      </Section>
      {requirements.length > 0 && (
        <Section title={t.requirements}>
          <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="apply-requirements">
            {requirements.map((r, i) => <li key={i}>{tx(r)}</li>)}
          </ul>
        </Section>
      )}
    </>
  );
  // Once the applicant starts, the job folds to one line so each step fits on a phone screen.
  if (compact) {
    return (
      <Card className={className} style={style}>
        <CardContent className="p-4">
          <details className="group" data-testid="apply-details">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <h1 className="min-w-0 text-base font-semibold leading-snug">{tx(taskOrder.title ?? "")}</h1>
              <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary">{t.jobDetails}<ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="space-y-5 pt-3">{factList}{details}</div>
          </details>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card className={className} style={style}>
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="space-y-3">
          <h1 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{tx(taskOrder.title ?? "")}</h1>
          {factList}
        </div>
        {details}
      </CardContent>
    </Card>
  );
}

/** Reassurance under the form: how long it takes, how we reach them, how to stop, who to call. */
export function ApplyTrustFooter({ lang }: { lang: ApplyLang }) {
  const t = APPLY_TEXT[lang];
  return (
    <footer className="mx-auto w-fit max-w-full space-y-1 rounded-lg bg-black/55 px-3 py-2 text-center text-xs text-white/90" data-testid="apply-trust">
      <p>{t.trust}</p>
      <p>
        Fairfield Response Group · {t.questions}{" "}
        <CompanyTextLink className="inline-flex min-h-11 items-center px-1 font-medium underline underline-offset-2 sm:min-h-0" />
        {" · "}
        <a className="inline-flex min-h-11 items-center px-1 underline underline-offset-2 sm:min-h-0" href="/legal/privacy">{t.privacy}</a>
      </p>
    </footer>
  );
}
