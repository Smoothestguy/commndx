import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PAGE_SIZES, pageWindow } from "@/lib/pageSize";
import { cn } from "@/lib/utils";

/** "Show 20" selector, "1–20 of 136" and Previous / Next for a list that downloads one page at a time. */
export function PageSizeBar({ page, size, total, onPage, onSize, busy, className, noun = "Applicants" }: {
  noun?: string; page: number; size: number; total: number; onPage: (page: number) => void; onSize: (size: number) => void; busy?: boolean; className?: string;
}) {
  const w = pageWindow(page, size, total);
  return (
    <nav aria-label={`${noun} pages`} data-testid="page-size-bar" className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm", className)}>
      <label className="flex items-center gap-2 text-muted-foreground">
        Show
        <select aria-label={`${noun} per page`} value={size} onChange={(e) => onSize(Number(e.target.value))} className="h-11 rounded-md border bg-background px-2 text-foreground sm:h-9">
          {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <span className="tabular-nums text-muted-foreground" aria-live="polite" data-testid="page-range">{busy ? "Loading…" : w.label}</span>
      <span className="flex items-center gap-2">
        <Button type="button" variant="outline" className="h-11 px-3 sm:h-9" disabled={!w.hasPrevious || busy} onClick={() => onPage(w.page - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
        <Button type="button" variant="outline" className="h-11 px-3 sm:h-9" disabled={!w.hasNext || busy} onClick={() => onPage(w.page + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
      </span>
    </nav>
  );
}
