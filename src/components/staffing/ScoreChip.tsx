import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { breakdownOf, scoreBand, type ScoredApplication } from "@/lib/applicationScore";

const bandClass = {
  high: "bg-green-500/15 text-green-700 dark:text-green-300 border-green-500/40",
  mid: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  low: "bg-muted text-muted-foreground border-border",
} as const;

/** Score chip; tap or hover-click opens the plain-English breakdown. `score` overrides the stored total (per-position lists). */
export function ScoreChip({ application, score, className }: { application: ScoredApplication; score?: number; className?: string }) {
  const value = score ?? application.score;
  if (value == null) return <span className="text-xs text-muted-foreground">—</span>;
  const b = breakdownOf(application);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Score ${value} of 100. Show why`}
          onClick={(e) => e.stopPropagation()}
          className={cn("inline-flex h-7 min-w-[2.5rem] items-center justify-center rounded-full border px-2 text-xs font-semibold tabular-nums", bandClass[scoreBand(value)], className)}
        >
          {value}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3 text-sm" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-semibold">Score {value} / 100</span>
          {score != null && score !== application.score && <span className="text-xs text-muted-foreground">for this position (overall {application.score ?? "—"})</span>}
        </div>
        {(b.flags ?? []).length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1">
            {(b.flags ?? []).map((f) => (
              <span key={f.key} className="rounded border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">{f.label}</span>
            ))}
          </div>
        )}
        <ul className="space-y-1.5">
          {(b.components ?? []).map((c) => (
            <li key={c.key} className="flex gap-2">
              <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">{c.points}/{c.max}</span>
              <span className="min-w-0"><span className="font-medium">{c.label}</span><span className="block text-xs text-muted-foreground">{c.reason}</span></span>
            </li>
          ))}
        </ul>
        {(b.components ?? []).length === 0 && <p className="text-xs text-muted-foreground">No breakdown recorded yet.</p>}
      </PopoverContent>
    </Popover>
  );
}
