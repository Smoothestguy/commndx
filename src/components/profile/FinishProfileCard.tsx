import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BiometricPhotoStep } from "@/components/apply/BiometricPhotoStep";
import { ChipGroup } from "@/components/apply/ChipGroup";
import { FLOW_TEXT, optionLabel, standardQuestion } from "@/lib/applyFlow";
import type { ApplyLang } from "@/lib/applyPage";
import { PROFILE_TEXT, type Gap, type GapKey, type ProfilePatch } from "@/lib/profileGaps";
import { BOOT_SIZES, SHIRT_SIZES } from "../../../supabase/functions/_shared/assignmentConfirm";

interface Props {
  gaps: Gap[];
  lang: ApplyLang;
  value: ProfilePatch;
  onChange: (next: ProfilePatch) => void;
  /** Gaps this screen already asks for elsewhere (the apply form has its own ZIP and email fields). */
  hide?: GapKey[];
  /** Standard question ids the surrounding form already asks; they are not repeated here. */
  hideQuestions?: string[];
  /** Required gaps still open after the person tried to continue. */
  invalid?: GapKey[];
  upload?: (file: File) => Promise<string>;
  onUploadingChange?: (busy: boolean) => void;
  showHeader?: boolean;
  /** Inside another card (the assignment page's "A few details"): no frame of its own. */
  bare?: boolean;
}

const START = ["Today", "Within 3 days", "Within a week", "Later"];
const chips = (id: string, values: string[], lang: ApplyLang) => values.map((v) => ({ value: v, label: optionLabel(standardQuestion(id), v, lang) }));
const qLabel = (id: string, lang: ApplyLang) => standardQuestion(id)?.[lang] ?? id;

/**
 * Shows ONLY what the person's profile is missing. The same card is used after the phone code on the apply
 * page, on the worker portal home, after an assignment confirmation and on the texted profile link.
 * Required items block; recommended and optional ones can be left empty.
 */
export function FinishProfileCard({ gaps, lang, value, onChange, hide = [], hideQuestions = [], invalid = [], upload, onUploadingChange, showHeader = true, bare = false }: Props) {
  const t = PROFILE_TEXT[lang], f = FLOW_TEXT[lang];
  const shown = gaps.filter((g) => !hide.includes(g.gap));
  const has = (k: GapKey) => shown.find((g) => g.gap === k);
  const set = (patch: Partial<ProfilePatch>) => onChange({ ...value, ...patch });
  const askStart = !hideQuestions.includes("available_start"), askDays = !hideQuestions.includes("days_per_week"), askShift = !hideQuestions.includes("shift_pref");
  const availability = has("availability") && (askStart || askDays || askShift) ? has("availability") : undefined;
  const workAuth = has("work_auth") && !hideQuestions.includes("work_auth") ? has("work_auth") : undefined;
  const sex = has("sex"), shirt = has("shirt_size"), boot = has("boot_size");
  const main = [has("photo"), has("biometric_consent"), has("terms"), has("zip"), availability, sex, shirt, boot].filter(Boolean) as Gap[];
  const extra = [has("sms_consent"), has("email"), workAuth].filter(Boolean) as Gap[];
  if (!main.length && !extra.length) return null;
  const tag = (g: Gap) => (
    <span className={g.level === "required" ? "text-xs font-semibold text-destructive" : "text-xs font-medium text-muted-foreground"}>
      {g.level === "required" ? t.required : g.level === "recommended" ? t.recommended : t.optional}
    </span>
  );
  const bad = (k: GapKey) => invalid.includes(k);
  const photo = has("photo"), bio = has("biometric_consent"), terms = has("terms"), zip = has("zip"), sms = has("sms_consent"), email = has("email");

  return (
    <section className={bare ? "space-y-4" : "space-y-4 rounded-lg border border-primary/40 bg-primary/5 p-4"} data-testid="finish-profile" data-field-id="finish-profile" aria-label={bare ? undefined : t.title}>
      {showHeader && (
        <div>
          <h3 className="text-base font-semibold leading-tight">{t.title}</h3>
          <p className="text-sm text-muted-foreground">{main.length ? t.sub : t.subOptionalOnly}</p>
        </div>
      )}

      {(photo || bio) && (
        <div data-gap={photo ? "photo" : "biometric_consent"} className="space-y-1">
          <BiometricPhotoStep
            lang={lang}
            consent={!!value.biometric_consent}
            onConsent={(v) => set({ biometric_consent: v, ...(v ? {} : { photo_url: undefined }) })}
            value={value.photo_url ?? null}
            onChange={(url) => set({ photo_url: url ?? undefined })}
            required={(photo ?? bio)!.level === "required"}
            error={bad("photo") ? f.errPhotoRequired : bad("biometric_consent") ? f.errBioConsent : null}
            upload={upload}
            onUploadingChange={onUploadingChange}
            consentOnly={!photo}
            note={!photo ? t.photoOnFile : undefined}
          />
        </div>
      )}

      {terms && (
        <div data-gap="terms" className="space-y-1.5 rounded-md border bg-background/70 p-3">
          <div className="flex items-start gap-3">
            <Checkbox id="profile-terms" checked={!!value.terms} onCheckedChange={(c) => set({ terms: c === true })} className="mt-0.5 h-6 w-6" aria-invalid={bad("terms") || undefined} />
            <div className="space-y-1">
              <Label htmlFor="profile-terms" className="cursor-pointer text-sm font-medium leading-relaxed">{t.termsAgree} <span className="text-destructive">*</span></Label>
              <p className="flex flex-wrap gap-x-4 text-xs">
                <a href="/legal/terms" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{f.terms}</a>
                <a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{f.privacy}</a>
              </p>
            </div>
          </div>
          {bad("terms") && <p role="alert" className="text-sm font-medium text-destructive">{f.errConsent}</p>}
        </div>
      )}

      {zip && (
        <div data-gap="zip" className="space-y-1.5">
          <Label htmlFor="profile-zip" className="text-sm font-medium">{t.zip} <span className="text-destructive">*</span></Label>
          <Input id="profile-zip" inputMode="numeric" autoComplete="postal-code" maxLength={5} className="h-11 max-w-40" value={value.zip ?? ""}
            onChange={(e) => set({ zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} aria-invalid={bad("zip") || undefined} />
          <p className="text-xs text-muted-foreground">{bad("zip") ? <span role="alert" className="font-medium text-destructive">{t.errZip}</span> : t.zipHelp}</p>
        </div>
      )}

      {availability && (
        <div data-gap="availability" className="space-y-3">
          <div className="flex items-center justify-between gap-2"><span className="sr-only">{t.recommended}</span>{tag(availability)}</div>
          {askStart && <ChipGroup label={qLabel("available_start", lang)} value={value.available_start ?? ""} onChange={(v) => set({ available_start: v || undefined })} options={chips("available_start", START, lang)} />}
          {askDays && <ChipGroup compact label={qLabel("days_per_week", lang)} value={value.days_per_week ?? ""} onChange={(v) => set({ days_per_week: v || undefined })} options={chips("days_per_week", ["1", "2", "3", "4", "5", "6", "7"], lang)} />}
          {askShift && <ChipGroup label={qLabel("shift_pref", lang)} value={value.shift_pref ?? ""} onChange={(v) => set({ shift_pref: v || undefined })} options={chips("shift_pref", ["Day", "Night", "Either"], lang)} />}
        </div>
      )}

      {sex && (
        <div data-gap="sex">
          <ChipGroup label={`${t.sex} *`} value={value.gender ?? ""} onChange={(v) => set({ gender: v === "male" || v === "female" ? v : undefined })}
            options={[{ value: "male", label: t.male }, { value: "female", label: t.female }]} />
          {bad("sex") && <p role="alert" className="mt-1 text-sm font-medium text-destructive">{t.errRequired}</p>}
        </div>
      )}

      {shirt && (
        <div data-gap="shirt_size">
          <ChipGroup compact label={`${t.shirt} *`} value={value.shirt_size ?? ""} onChange={(v) => set({ shirt_size: v || undefined })} options={SHIRT_SIZES.map((s) => ({ value: s, label: s }))} />
          {bad("shirt_size") && <p role="alert" className="mt-1 text-sm font-medium text-destructive">{t.errRequired}</p>}
        </div>
      )}

      {boot && (
        <div data-gap="boot_size" className="space-y-1.5">
          <Label htmlFor="profile-boot" className="text-sm font-medium">{t.boot} <span className="text-destructive">*</span></Label>
          <select id="profile-boot" className="h-11 w-full max-w-40 rounded-md border border-input bg-background px-3 text-base" value={value.boot_size ?? ""}
            onChange={(e) => set({ boot_size: e.target.value || undefined })} aria-invalid={bad("boot_size") || undefined}>
            <option value="">{t.bootPick}</option>
            {BOOT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{bad("boot_size") ? <span role="alert" className="font-medium text-destructive">{t.errRequired}</span> : t.bootHelp}</p>
        </div>
      )}

      {extra.length > 0 && (
        <div className="space-y-3 border-t pt-3" data-testid="finish-profile-optional">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.optionalHeading}</p>
          {sms && (
            <div data-gap="sms_consent" className="flex items-start gap-3 rounded-md border bg-background/70 p-3">
              <Checkbox id="profile-sms" checked={!!value.sms_consent} onCheckedChange={(c) => set({ sms_consent: c === true })} className="mt-0.5 h-6 w-6" />
              <div className="space-y-1">
                <Label htmlFor="profile-sms" className="cursor-pointer text-sm font-medium leading-relaxed">{t.smsTitle}</Label>
                <p className="text-xs leading-relaxed text-muted-foreground">{f.smsDisclosure}</p>
              </div>
            </div>
          )}
          {email && (
            <div data-gap="email" className="space-y-1.5">
              <Label htmlFor="profile-email" className="text-sm font-medium">{t.email}</Label>
              <Input id="profile-email" type="email" inputMode="email" autoComplete="email" className="h-11" value={value.email ?? ""} onChange={(e) => set({ email: e.target.value })} aria-invalid={bad("email") || undefined} />
              <p className="text-xs text-muted-foreground">{bad("email") ? <span role="alert" className="font-medium text-destructive">{t.errEmail}</span> : t.emailHelp}</p>
            </div>
          )}
          {workAuth && (
            <div data-gap="work_auth">
              <ChipGroup label={qLabel("work_auth", lang)} value={value.work_auth ?? ""} onChange={(v) => set({ work_auth: v || undefined })} options={chips("work_auth", ["Yes", "No"], lang)} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
