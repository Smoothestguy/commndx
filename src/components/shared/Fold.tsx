import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** A closed-by-default section below a main table: its content is only built (and its data only loaded) once opened. */
export function Fold({ title, hint, children, id, defaultOpen = false }: { title: string; hint?: ReactNode; children: ReactNode; id?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section id={id} className="rounded-md border bg-card scroll-mt-24" aria-label={title}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-10 w-full items-center gap-2 px-3 py-1.5 text-left text-sm">
        <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className="font-medium">{title}</span>
        {hint && <span className="min-w-0 truncate text-xs text-muted-foreground">{hint}</span>}
      </button>
      {open && <div className="border-t p-3">{children}</div>}
    </section>
  );
}
