import { ChevronDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { INTAKE_TEXT, IntakeLang, IntakeConsentState } from "@/lib/intakeConsents";

interface Props {
  lang: IntakeLang;
  value: IntakeConsentState;
  onChange: (v: IntakeConsentState) => void;
  errors?: Partial<Record<keyof IntakeConsentState, string | null>>;
  privacyUrl?: string;
  termsUrl?: string;
}

/**
 * One required tap sets every required consent (text messages and photo); each is still stored with its
 * own timestamp and version. The full text-message disclosure stays visible beside the box, never
 * hidden behind "Details", so the SMS consent remains explicit.
 */
export function IntakeConsentBlock({ lang, value, onChange, errors, privacyUrl, termsUrl }: Props) {
  const t = INTAKE_TEXT[lang];
  const all = value.sms && value.photo;
  const hasError = !!(errors?.sms || errors?.photo);
  return (
    <section className="space-y-3 rounded-lg border p-4" data-testid="intake-consents" data-field-id="intake-consents">
      <div className="flex items-start gap-3">
        <Checkbox
          id="intake-consent-all"
          checked={all}
          onCheckedChange={(c) => onChange({ sms: c === true, photo: c === true })}
          className="mt-0.5 h-6 w-6"
          aria-label={t.agreeAll}
          aria-invalid={hasError || undefined}
        />
        <div className="space-y-1.5">
          <Label htmlFor="intake-consent-all" className="cursor-pointer text-sm font-medium leading-relaxed">
            {t.agreeAll} <span className="text-destructive">*</span>
          </Label>
          <p className="text-xs leading-relaxed text-muted-foreground">{t.sms}</p>
          {hasError && <p role="alert" className="text-sm font-medium text-destructive">{t.agreeError}</p>}
        </div>
      </div>
      <Collapsible>
        <CollapsibleTrigger className="group flex min-h-9 items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline">
          {t.details}
          <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 pt-2 text-xs leading-relaxed text-muted-foreground">
          <div>
            <p className="font-medium text-foreground">{t.smsTitle}</p>
            <p>{t.sms}</p>
          </div>
          <div>
            <p className="font-medium text-foreground">{t.photoTitleShort}</p>
            <p>{t.photo}</p>
          </div>
          {(privacyUrl || termsUrl) && (
            <div className="flex gap-3">
              {termsUrl && <a href={termsUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Terms of Service</a>}
              {privacyUrl && <a href={privacyUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Privacy Policy</a>}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
