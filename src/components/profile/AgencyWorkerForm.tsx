import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BiometricPhotoStep } from "@/components/apply/BiometricPhotoStep";
import { ChipGroup } from "@/components/apply/ChipGroup";
import { AgencyWorkerExtras } from "@/components/profile/AgencyWorkerExtras";
import { PROFILE_TEXT } from "@/lib/profileGaps";
import { FORM_TEXT, STEPS, basicsProblems, employerStatement, firstOpenStep, type AgencyForm, type Basics, type FormLang, type Step } from "@/lib/agencyWorkerForm";
import { profilePhotoUploader, saveAgencyBasics, saveProfileGaps, submitAgencyForm, type ProfileAuth, type WorkerExtras } from "@/lib/profileUpdateApi";
import { BOOT_SIZES, SHIRT_SIZES } from "../../../supabase/functions/_shared/assignmentConfirm";

/** The employer statement, shown at the top of the form and again on the final confirm step. */
function EmployerNote({ lang, agency }: { lang: FormLang; agency: string }) {
  return <p className="rounded-md border border-primary/50 bg-primary/10 p-3 text-sm font-medium leading-relaxed" data-testid="employer-statement">{employerStatement(lang, agency)}</p>;
}

/**
 * Agency worker onboarding: five short steps, saved as the worker goes. Only the agency's name appears here;
 * the page around it carries the agency logo and the footer fine print.
 */
export function AgencyWorkerForm({ auth, lang, agency, initial, initialExtras }: { auth: ProfileAuth; lang: FormLang; agency: string; initial: AgencyForm; initialExtras: WorkerExtras }) {
  const t = FORM_TEXT[lang], pt = PROFILE_TEXT[lang];
  const [form, setForm] = useState(initial);
  const [extras, setExtras] = useState(initialExtras);
  const [step, setStep] = useState<Step>(() => firstOpenStep(initial, initialExtras));
  const [done, setDone] = useState(!!initial.completed_at);
  const [b, setB] = useState<Basics>({ first_name: initial.first_name ?? "", last_name: initial.last_name ?? "", email: initial.email ?? "", zip: initial.zip ?? "",
    gender: initial.gender ?? "", shirt_size: initial.shirt_size ?? "", boot_size: initial.boot_size ?? "" });
  const [bad, setBad] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ url: string | null; consent: boolean }>({ url: null, consent: false });
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState({ ack: initial.employer_ack, terms: initial.site_terms, text: initial.text_consent });
  // A warning belongs to the last attempt: it goes away as soon as the worker changes something.
  const clear = () => { setNote(null); setBad([]); };
  const upd = (patch: Partial<Basics>) => { setB((old) => ({ ...old, ...patch })); clear(); };
  const index = STEPS.indexOf(step);
  const go = (s: Step) => { setNote(null); setBad([]); setStep(s); window.scrollTo({ top: 0 }); };

  const saveYou = useMutation({
    mutationFn: async () => {
      const r = await saveAgencyBasics(auth, { first_name: b.first_name.trim(), last_name: b.last_name.trim(), email: b.email.trim(), zip: b.zip });
      const g = await saveProfileGaps(auth, { gender: b.gender as "male" | "female", shirt_size: b.shirt_size, boot_size: b.boot_size, language: lang });
      return { errors: [...r.errors, ...g.errors], form: r.form };
    },
    onSuccess: (r) => {
      if (r.errors.length) { setBad(r.errors.map((e) => (e === "name" ? "first_name" : e))); setNote(r.errors.includes("email") ? t.emailBad : r.errors.includes("name") ? t.nameBad : t.fix); return; }
      if (r.form) setForm({ ...r.form, gender: b.gender as "male" | "female", shirt_size: b.shirt_size, boot_size: b.boot_size });
      go("photo");
    },
    onError: () => setNote(t.failed),
  });
  const savePhoto = useMutation({
    mutationFn: () => saveProfileGaps(auth, { photo_url: photo.url!, biometric_consent: true, language: lang }),
    onSuccess: () => { setForm((f) => ({ ...f, has_photo: true })); go("contact"); },
    onError: () => setNote(t.failed),
  });
  const submit = useMutation({
    mutationFn: () => submitAgencyForm(auth, { employer_ack: confirm.ack, site_terms: confirm.terms, text_consent: confirm.text, language: lang }),
    onSuccess: (r) => { if (r.form) setForm(r.form); if (r.ok) { setDone(true); window.scrollTo({ top: 0 }); } else setNote(t.missing); },
    onError: () => setNote(t.failed),
  });
  const err = (k: string) => (bad.includes(k) ? { "aria-invalid": true as const, className: "h-11 border-destructive" } : { className: "h-11" });

  if (done) {
    return (
      <Card><CardContent className="space-y-3 p-5 text-center" data-testid="agency-form-done">
        <CheckCircle2 aria-hidden className="mx-auto h-8 w-8 text-emerald-500" />
        <h1 className="text-lg font-semibold">{t.doneTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.doneSub(agency)}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => { setDone(false); go("you"); }}>{t.edit}</Button>
      </CardContent></Card>
    );
  }

  const nav = (onNext: () => void, busy: boolean, nextLabel = t.next, disabled = false) => (
    <div className="flex gap-2">
      {index > 0 && <Button type="button" variant="outline" className="h-12" disabled={busy} onClick={() => go(STEPS[index - 1])}>{t.back}</Button>}
      <Button type="button" className="h-12 flex-1 text-base font-semibold" disabled={busy || disabled} onClick={onNext} data-testid="agency-form-next">
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? t.saving : nextLabel}
      </Button>
    </div>
  );
  const heading = { you: t.you, photo: t.photo, contact: t.contact, documents: t.documents, confirm: t.confirm }[step];

  return (
    <div className="space-y-4" data-testid="agency-worker-form" data-step={step}>
      <div>
        <p className="text-xs font-medium text-muted-foreground" aria-live="polite">{t.step(index + 1, STEPS.length)}</p>
        <h1 className="text-xl font-semibold leading-tight">{heading}</h1>
        <div className="mt-2 flex gap-1" aria-hidden>{STEPS.map((s, i) => <span key={s} className={`h-1 flex-1 rounded ${i <= index ? "bg-primary" : "bg-muted"}`} />)}</div>
      </div>
      {(step === "you" || step === "confirm") && <EmployerNote lang={lang} agency={agency} />}

      {step === "you" && (
        <Card><CardContent className="space-y-4 p-5">
          <p className="text-sm text-muted-foreground">{t.legal}</p>
          <div className="space-y-1"><Label htmlFor="aw-first">{t.first} *</Label><Input id="aw-first" autoComplete="given-name" maxLength={60} value={b.first_name} onChange={(e) => upd({ first_name: e.target.value })} {...err("first_name")} /></div>
          <div className="space-y-1"><Label htmlFor="aw-last">{t.last} *</Label><Input id="aw-last" autoComplete="family-name" maxLength={60} value={b.last_name} onChange={(e) => upd({ last_name: e.target.value })} {...err("last_name")} /></div>
          {form.phone_last4 && <div className="space-y-1"><p className="text-sm font-medium">{t.mobile}</p>
            <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="aw-mobile"><CheckCircle2 aria-hidden className="h-4 w-4 shrink-0 text-emerald-500" />{t.mobileOk(form.phone_last4)}</p></div>}
          <div className="space-y-1"><Label htmlFor="aw-email">{t.email} *</Label><Input id="aw-email" type="email" inputMode="email" autoComplete="email" maxLength={255} value={b.email} onChange={(e) => upd({ email: e.target.value })} {...err("email")} /></div>
          <div className="space-y-1"><Label htmlFor="aw-zip">{t.zip} *</Label><Input id="aw-zip" inputMode="numeric" autoComplete="postal-code" maxLength={5} value={b.zip} onChange={(e) => upd({ zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} {...err("zip")} className={`${err("zip").className} max-w-40`} /></div>
          <ChipGroup label={`${pt.sex} *`} value={b.gender} onChange={(v) => upd({ gender: v })} options={[{ value: "male", label: pt.male }, { value: "female", label: pt.female }]} />
          <ChipGroup compact label={`${pt.shirt} *`} value={b.shirt_size} onChange={(v) => upd({ shirt_size: v })} options={SHIRT_SIZES.map((s) => ({ value: s, label: s }))} />
          <div className="space-y-1.5">
            <Label htmlFor="aw-boot">{pt.boot} *</Label>
            <select id="aw-boot" className={`h-11 w-full max-w-40 rounded-md border bg-background px-3 text-base ${bad.includes("boot_size") ? "border-destructive" : "border-input"}`} value={b.boot_size} onChange={(e) => upd({ boot_size: e.target.value })}>
              <option value="">{pt.bootPick}</option>{BOOT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </CardContent></Card>
      )}

      {step === "photo" && (
        <Card><CardContent className="space-y-3 p-5">
          {form.has_photo && !photo.url && <p className="flex items-center gap-2 text-sm font-medium" data-testid="aw-photo-on-file"><CheckCircle2 aria-hidden className="h-4 w-4 text-emerald-500" />{t.photoDone}</p>}
          <BiometricPhotoStep lang={lang} consent={photo.consent} onConsent={(v) => { setPhoto({ consent: v, url: v ? photo.url : null }); clear(); }} value={photo.url} onChange={(url) => { setPhoto((ph) => ({ ...ph, url })); clear(); }}
            required={!form.has_photo} upload={profilePhotoUploader(auth)} onUploadingChange={setUploading} />
        </CardContent></Card>
      )}

      {step === "contact" && <AgencyWorkerExtras auth={auth} lang={lang} initial={extras} sections={["emergency", "languages"]} onChange={(x) => { setExtras(x); clear(); }} />}
      {step === "documents" && <>
        <p className="text-sm text-muted-foreground">{t.documentsHelp}</p>
        <AgencyWorkerExtras auth={auth} lang={lang} initial={extras} sections={["certs", "id"]} onChange={setExtras} idHelp={t.idHelp(agency)} />
      </>}

      {step === "confirm" && (
        <Card><CardContent className="space-y-4 p-5">
          <div className="flex items-start gap-3">
            <Checkbox id="aw-ack" checked={confirm.ack} onCheckedChange={(c) => { setConfirm({ ...confirm, ack: c === true }); clear(); }} className="mt-0.5 h-6 w-6" />
            <Label htmlFor="aw-ack" className="cursor-pointer text-sm font-medium leading-relaxed">{t.ack} *</Label>
          </div>
          <div className="space-y-2 border-t pt-4">
            <h2 className="text-base font-semibold">{t.termsTitle}</h2>
            <dl className="space-y-2 text-sm" data-testid="aw-site-terms">{t.terms.map(([k, v]) => <div key={k}><dt className="font-medium">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>)}</dl>
            <div className="flex items-start gap-3 pt-1">
              <Checkbox id="aw-terms" checked={confirm.terms} onCheckedChange={(c) => { setConfirm({ ...confirm, terms: c === true }); clear(); }} className="mt-0.5 h-6 w-6" />
              <Label htmlFor="aw-terms" className="cursor-pointer text-sm font-medium leading-relaxed">{t.termsAgree} *</Label>
            </div>
          </div>
          <div className="flex items-start gap-3 border-t pt-4">
            <Checkbox id="aw-text" checked={confirm.text} onCheckedChange={(c) => setConfirm({ ...confirm, text: c === true })} className="mt-0.5 h-6 w-6" />
            <div className="space-y-1">
              <Label htmlFor="aw-text" className="cursor-pointer text-sm font-medium leading-relaxed">{t.textTitle}</Label>
              <p className="text-xs leading-relaxed text-muted-foreground">{t.textHelp}</p>
            </div>
          </div>
        </CardContent></Card>
      )}

      {note && <p role="alert" className="text-sm font-medium text-destructive" data-testid="agency-form-note">{note}</p>}
      {step === "you" && nav(() => { const p = basicsProblems(b); setBad(p); if (p.length) { setNote(t.fix); return; } setNote(null); saveYou.mutate(); }, saveYou.isPending)}
      {step === "photo" && nav(() => { if (photo.url && photo.consent) { savePhoto.mutate(); return; } if (form.has_photo) { go("contact"); return; } setNote(t.photoNeed); }, savePhoto.isPending || uploading)}
      {step === "contact" && nav(() => { if (!extras.emergency || !extras.languages.length) { setNote(t.contactNeed); return; } go("documents"); }, false)}
      {step === "documents" && nav(() => go("confirm"), false)}
      {step === "confirm" && nav(() => { setNote(null); submit.mutate(); }, submit.isPending, t.submit, !confirm.ack || !confirm.terms)}
    </div>
  );
}
