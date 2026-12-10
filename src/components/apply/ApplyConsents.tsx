import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { FLOW_TEXT } from "@/lib/applyFlow";
import type { ApplyLang } from "@/lib/applyPage";

/**
 * One required tap: Terms + text messages. The full text-message disclosure is always visible beside the
 * box (never hidden), so the SMS consent stays explicit. The biometric photo consent is NOT part of this
 * box; it has its own card and its own stored timestamp.
 */
export function ApplyConsents({ lang, checked, onChange, error, termsUrl, privacyUrl }: {
  lang: ApplyLang; checked: boolean; onChange: (v: boolean) => void; error?: string | null; termsUrl?: string; privacyUrl?: string;
}) {
  const t = FLOW_TEXT[lang];
  return (
    <section className="scroll-mt-24 space-y-2 rounded-lg border p-4" data-testid="apply-consents" data-field-id="intake-consents">
      <div className="flex items-start gap-3">
        <Checkbox id="apply-consent-all" checked={checked} onCheckedChange={(c) => onChange(c === true)} className="mt-0.5 h-6 w-6" aria-invalid={!!error || undefined} />
        <div className="space-y-1.5">
          <Label htmlFor="apply-consent-all" className="cursor-pointer text-sm font-medium leading-relaxed">{t.agreeAll} <span className="text-destructive">*</span></Label>
          <p className="text-xs leading-relaxed text-muted-foreground">{t.smsDisclosure}</p>
          <p className="flex flex-wrap gap-x-4 text-xs">
            <a href={termsUrl || "/legal/terms"} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{t.terms}</a>
            <a href={privacyUrl || "/legal/privacy"} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{t.privacy}</a>
          </p>
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        </div>
      </div>
    </section>
  );
}
