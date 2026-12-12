import { useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { AGREEMENT_TEXT, allAgreed, type AgreementLang } from "@/lib/agreements";
import { cn } from "@/lib/utils";

export type AgreementRow = {
  key: string; title: string; required?: boolean; checked: boolean; onChange: (v: boolean) => void;
  /** Full legal text, shown only behind "View". */ view?: ReactNode;
  /** Fine print: the title itself is the full wording, in small muted text. */ small?: boolean;
  error?: string | null; testId?: string;
};

// The full text opens over the page (a popover, or a bottom sheet on phones), so the form never moves when it opens.
function ViewText({ title, label, close, children }: { title: string; label: string; close: string; children: ReactNode }) {
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);
  const link = "-my-2 inline-flex min-h-11 items-center text-[13px] font-medium text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  if (phone) {
    return (<>
      <button type="button" className={link} aria-label={`${label}: ${title}`} onClick={() => setOpen(true)}>{label}</button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" aria-describedby={undefined} className="max-h-[80dvh] rounded-t-xl" data-testid="agreement-text">
          <SheetHeader><SheetTitle className="pr-6 text-left text-base">{title}</SheetTitle></SheetHeader>
          <div className="mt-3 max-h-[50dvh] overflow-y-auto text-[13px] leading-relaxed text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2">{children}</div>
          <button type="button" className="mt-4 min-h-11 w-full rounded-md border text-sm font-medium" onClick={() => setOpen(false)}>{close}</button>
        </SheetContent>
      </Sheet>
    </>);
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button type="button" className={link} aria-label={`${label}: ${title}`}>{label}</button></PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-80 p-3" data-testid="agreement-text">
        <div className="max-h-[140px] overflow-y-auto pr-1 text-xs leading-relaxed text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

/** One bordered box: "Agree to all", then one row per consent. Required rows carry a small "Required" tag. */
export function Agreements({ lang, rows, onAll, idPrefix = "agree" }: { lang: AgreementLang; rows: AgreementRow[]; onAll: (v: boolean) => void; idPrefix?: string }) {
  const t = AGREEMENT_TEXT[lang];
  if (!rows.length) return null;
  const box = "h-6 w-6 shrink-0";
  return (
    <section aria-labelledby={`${idPrefix}-title`} className="space-y-3" data-testid="agreements">
      <h3 id={`${idPrefix}-title`} className="text-base font-semibold leading-tight">{t.title}</h3>
      <div className="divide-y rounded-lg border">
        {rows.length > 1 && (
          <div className="flex items-center gap-3 px-4 py-2">
            <Checkbox id={`${idPrefix}-all`} className={box} checked={allAgreed(rows)} onCheckedChange={(c) => onAll(c === true)} data-testid="agree-all" />
            <label htmlFor={`${idPrefix}-all`} className="flex min-h-11 flex-1 cursor-pointer items-center text-base font-medium leading-snug">{t.all}</label>
          </div>
        )}
        {rows.map((r) => (
          <div key={r.key} data-item={r.key} data-testid={r.testId} className="scroll-mt-24 px-4 py-2">
            <div className="flex items-start gap-3">
              <Checkbox id={`${idPrefix}-${r.key}`} className={cn(box, "mt-2.5")} checked={r.checked} onCheckedChange={(c) => r.onChange(c === true)} aria-required={r.required || undefined} aria-invalid={r.error ? true : undefined} />
              <div className="flex min-w-0 flex-1 flex-col gap-x-3 sm:flex-row sm:items-center sm:justify-between">
                <label htmlFor={`${idPrefix}-${r.key}`} className={cn("flex min-h-11 cursor-pointer items-center py-1 leading-snug", r.small ? "text-xs text-muted-foreground" : "text-base")}>{r.title}</label>
                {(r.required || r.view) && (
                  <div className="flex shrink-0 items-center gap-3 pb-1 sm:pb-0">
                    {r.required && <span className="rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none text-muted-foreground">{t.required}</span>}
                    {r.view && <ViewText title={r.title} label={t.view} close={t.close}>{r.view}</ViewText>}
                  </div>
                )}
              </div>
            </div>
            {r.error && <p role="alert" className="pb-1 pl-9 text-[13px] font-medium text-destructive">{r.error}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
