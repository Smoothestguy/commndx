import { useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { AGREEMENT_TEXT, termsLine, type AgreementLang } from "@/lib/agreements";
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
  const link = "inline-flex min-h-11 shrink-0 items-center px-1 text-xs font-normal text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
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

const A = "underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** The Terms have no checkbox: this small line sits right above the button, and tapping the button is the acceptance. */
export function TermsLine({ lang, action, formal }: { lang: AgreementLang; action: string; formal?: boolean }) {
  const t = termsLine(lang, action, formal);
  return (
    <p className="text-xs font-normal leading-snug text-muted-foreground" data-testid="terms-line">
      {t.pre}<a href="/legal/terms" target="_blank" rel="noopener noreferrer" className={A}>{t.terms}</a>{t.and}<a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className={A}>{t.privacy}</a>{t.end}
    </p>
  );
}

/** Quiet consent rows: a thin divider, then one compact row per consent (16px box, 12px muted label, 44px tap height). No tags, no "agree to all". */
export function Agreements({ lang, rows, idPrefix = "agree", divider = true }: { lang: AgreementLang; rows: AgreementRow[]; idPrefix?: string; divider?: boolean }) {
  const t = AGREEMENT_TEXT[lang];
  if (!rows.length) return null;
  return (
    <section aria-label={t.title} className={cn(divider && "border-t pt-1")} data-testid="agreements">
      {rows.map((r) => (
        <div key={r.key} data-item={r.key} data-testid={r.testId} className="scroll-mt-24">
          <div className="flex items-center gap-2">
            <label htmlFor={`${idPrefix}-${r.key}`} className={cn("flex min-h-11 min-w-0 flex-1 cursor-pointer gap-2.5 font-normal leading-snug text-muted-foreground", r.small ? "items-start py-2 text-[11px]" : "items-center text-xs")}>
              <Checkbox id={`${idPrefix}-${r.key}`} className={cn("h-4 w-4 shrink-0 border-muted-foreground/70 data-[state=checked]:border-primary", r.small && "mt-px")} checked={r.checked} onCheckedChange={(c) => r.onChange(c === true)} aria-required={r.required || undefined} aria-invalid={r.error ? true : undefined} />
              <span>{r.title}</span>
            </label>
            {r.view && <ViewText title={r.title} label={t.view} close={t.close}>{r.view}</ViewText>}
          </div>
          {r.error && <p role="alert" className="pb-1.5 pl-[26px] text-xs font-medium text-destructive">{r.error}</p>}
        </div>
      ))}
    </section>
  );
}
