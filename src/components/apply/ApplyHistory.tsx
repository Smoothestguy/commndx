import { FLOW_TEXT, type HistoryRow } from "@/lib/applyFlow";
import type { ApplyLang } from "@/lib/applyPage";
import { cn } from "@/lib/utils";

const TONE: Record<HistoryRow["status"], string> = {
  received: "border-white/25 text-foreground",
  under_review: "border-amber-400/60 text-amber-200",
  hired: "border-emerald-400/60 text-emerald-200",
  not_selected: "border-white/25 text-muted-foreground",
  closed: "border-white/25 text-muted-foreground",
};

/** Shown only after the texted code was verified: job, date applied and a simple status. Nothing else. */
export function ApplyHistory({ rows, lang }: { rows: HistoryRow[]; lang: ApplyLang }) {
  const t = FLOW_TEXT[lang];
  const date = (iso: string) => new Date(iso).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <section aria-label={t.historyTitle} className="space-y-2 rounded-lg border p-3" data-testid="apply-history">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.historyTitle}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{t.historyEmpty}</p> : (
        <ul className="divide-y">
          {rows.map((r, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{r.title}</p>
                <p className="text-xs text-muted-foreground">{t.applied(date(r.applied_at))}</p>
              </div>
              <span className={cn("shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium", TONE[r.status] ?? TONE.received)}>{t.status[r.status] ?? t.status.received}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
