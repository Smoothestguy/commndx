import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BiometricPhotoStep } from "@/components/apply/BiometricPhotoStep";
import { ChipGroup } from "@/components/apply/ChipGroup";
import { Agreements, TermsLine } from "@/components/profile/Agreements";
import { AgencyWorkerExtras } from "@/components/profile/AgencyWorkerExtras";
import { AGREEMENT_TEXT } from "@/lib/agreements";
import { FLOW_TEXT } from "@/lib/applyFlow";
import { PROFILE_TEXT } from "@/lib/profileGaps";
import { FORM_TEXT, STEPS, basicsProblems, emailConsent, employerAcceptance, finishProblems, firstOpenStep, formFinished, locationQuestion, textConsent, type AgencyForm, type Basics, type FormLang, type Step } from "@/lib/agencyWorkerForm";
import { profilePhotoUploader, saveAgencyBasics, saveProfileGaps, saveWorkerExtras, submitAgencyForm, type ProfileAuth, type WorkerExtras } from "@/lib/profileUpdateApi";
import { BOOT_SIZES, SHIRT_SIZES } from "../../../supabase/functions/_shared/assignmentConfirm";

/**
 * Agency worker onboarding: three short steps (about a minute on a phone), saved as the worker goes. Only the agency's
 * name appears here; the page around it carries the agency logo and the footer fine print. Sizes show only when
 * Fairfield issues gear and certifications only when a task order requires one.
 */
export function AgencyWorkerForm({ auth, lang, agency, initial, initialExtras }: { auth: ProfileAuth; lang: FormLang; agency: string; initial: AgencyForm; initialExtras: WorkerExtras }) {
  const t = FORM_TEXT[lang], pt = PROFILE_TEXT[lang], ag = AGREEMENT_TEXT[lang];
  const [form, setForm] = useState(initial);
  const [extras, setExtras] = useState(initialExtras);
  const [step, setStep] = useState<Step>(() => firstOpenStep(initial, initialExtras));
  const [done, setDone] = useState(formFinished(initial));
  const [b, setB] = useState<Basics>({ first_name: initial.first_name ?? "", last_name: initial.last_name ?? "", em_name: initialExtras.emergency?.name ?? "", em_phone: initialExtras.emergency?.phone ?? "",
    email: initial.email ?? "", zip: initial.zip ?? "", shirt_size: initial.shirt_size ?? "", boot_size: initial.boot_size ?? "" });
  const [bad, setBad] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ url: string | null; consent: boolean }>({ url: null, consent: false });
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState<{ ack: boolean; location: boolean | null; text: boolean; email: boolean }>({ ack: initial.employer_ack, location: initial.location, text: initial.text_consent, email: !!initial.email_consent });
  // The email consent is asked only when an email is on file; the email itself stays optional.
  const consentOnly = !!form.photo_needs_consent && !form.has_photo;
  const hasEmail = !!(form.email ?? "").trim();
  const gear = form.asks.gear;
  // A warning belongs to the last attempt: it goes away as soon as the worker changes something.
  const clear = () => { setNote(null); setBad([]); setRowErr(null); };
  const upd = (patch: Partial<Basics>) => { setB((old) => ({ ...old, ...patch })); clear(); };
  const index = STEPS.indexOf(step);
  const go = (s: Step) => { setNote(null); setBad([]); setStep(s); window.scrollTo({ top: 0 }); };

  const saveYou = useMutation({
    mutationFn: async () => {
      const email = b.email.trim();
      const r = await saveAgencyBasics(auth, { first_name: b.first_name.trim(), last_name: b.last_name.trim(), ...(email ? { email } : {}), ...(b.zip ? { zip: b.zip } : {}) });
      if (r.errors.length) return { errors: r.errors, form: r.form, extras: null };
      const x = await saveWorkerExtras(auth, { emergency: { name: b.em_name.trim(), phone: b.em_phone.trim() } });
      const g = gear ? await saveProfileGaps(auth, { shirt_size: b.shirt_size, boot_size: b.boot_size, language: lang }) : { errors: [] as string[] };
      return { errors: g.errors, form: r.form, extras: x.extras };
    },
    onSuccess: (r) => {
      if (r.errors.length) { setBad(r.errors.map((e) => (e === "name" ? "first_name" : e))); setNote(r.errors.includes("email") ? t.emailBad : r.errors.includes("name") ? t.nameBad : t.fix); return; }
      if (r.form) setForm({ ...r.form, ...(gear ? { shirt_size: b.shirt_size, boot_size: b.boot_size } : {}) });
      if (r.extras) setExtras(r.extras);
      go("photo");
    },
    onError: (e) => setNote((e as Error).message && (e as Error).message !== "Request failed" ? (e as Error).message : t.failed),
  });
  const savePhoto = useMutation({
    // A photo already on file only needs its consent; nobody is asked to take it again.
    mutationFn: () => saveProfileGaps(auth, { ...(photo.url ? { photo_url: photo.url } : {}), biometric_consent: true, language: lang }),
    onSuccess: () => { setForm((f) => ({ ...f, has_photo: true, photo_needs_consent: false })); go("finish"); },
    onError: () => setNote(t.failed),
  });
  const submit = useMutation({
    // Tapping Submit is the Terms acceptance: it is recorded (time and version) before the form is submitted.
    mutationFn: async () => { await saveProfileGaps(auth, { terms: true, language: lang }); return submitAgencyForm(auth, { employer_ack: confirm.ack, location: confirm.location === true, text_consent: confirm.text, email_consent: hasEmail && confirm.email, language: lang }); },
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

  const nav = (onNext: () => void, busy: boolean, nextLabel = t.next, soft = false) => (
    <div className="flex gap-2">
      {index > 0 && <Button type="button" variant="outline" className="h-12" disabled={busy} onClick={() => go(STEPS[index - 1])}>{t.back}</Button>}
      <Button type="button" className={`h-12 flex-1 text-base font-semibold ${soft ? "opacity-50" : ""}`} disabled={busy} aria-disabled={soft || undefined} onClick={onNext} data-testid="agency-form-next">
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? t.saving : nextLabel}
      </Button>
    </div>
  );
  const heading = { you: t.you, photo: t.photo, finish: t.finish }[step];

  return (
    <div className="space-y-4" data-testid="agency-worker-form" data-step={step}>
      <div>
        <p className="text-xs font-medium text-muted-foreground" aria-live="polite">{t.step(index + 1, STEPS.length)}</p>
        <h1 className="text-xl font-semibold leading-tight">{heading}</h1>
        <div className="mt-2 flex gap-1" aria-hidden>{STEPS.map((s, i) => <span key={s} className={`h-1 flex-1 rounded ${i <= index ? "bg-primary" : "bg-muted"}`} />)}</div>
      </div>

      {step === "you" && (
        <Card><CardContent className="space-y-4 p-5">
          <p className="text-sm text-muted-foreground">{t.legal}</p>
          <div className="space-y-1"><Label htmlFor="aw-first">{t.first} *</Label><Input id="aw-first" autoComplete="given-name" maxLength={60} value={b.first_name} onChange={(e) => upd({ first_name: e.target.value })} {...err("first_name")} /></div>
          <div className="space-y-1"><Label htmlFor="aw-last">{t.last} *</Label><Input id="aw-last" autoComplete="family-name" maxLength={60} value={b.last_name} onChange={(e) => upd({ last_name: e.target.value })} {...err("last_name")} /></div>
          {form.phone_last4 && <div className="space-y-1"><p className="text-sm font-medium">{t.mobile}</p>
            <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="aw-mobile"><CheckCircle2 aria-hidden className="h-4 w-4 shrink-0 text-emerald-500" />{t.mobileOk(form.phone_last4)}</p></div>}
          <fieldset className="space-y-3 border-t pt-4">
            <legend className="sr-only">{t.emergency}</legend>
            <p className="text-sm font-semibold" aria-hidden>{t.emergency}</p>
            <div className="space-y-1"><Label htmlFor="aw-em-name">{t.emName} *</Label><Input id="aw-em-name" autoComplete="off" maxLength={120} value={b.em_name} onChange={(e) => upd({ em_name: e.target.value })} {...err("em_name")} /></div>
            <div className="space-y-1"><Label htmlFor="aw-em-phone">{t.emPhone} *</Label><Input id="aw-em-phone" type="tel" inputMode="tel" autoComplete="off" maxLength={25} value={b.em_phone} onChange={(e) => upd({ em_phone: e.target.value })} {...err("em_phone")} /></div>
          </fieldset>
          {gear && <fieldset className="space-y-3 border-t pt-4" data-testid="aw-gear">
            <legend className="sr-only">{t.gear}</legend>
            <ChipGroup compact label={`${pt.shirt} *`} value={b.shirt_size} onChange={(v) => upd({ shirt_size: v })} options={SHIRT_SIZES.map((s) => ({ value: s, label: s }))} />
            <div className="space-y-1.5">
              <Label htmlFor="aw-boot">{pt.boot} *</Label>
              <select id="aw-boot" className={`h-11 w-full max-w-40 rounded-md border bg-background px-3 text-base ${bad.includes("boot_size") ? "border-destructive" : "border-input"}`} value={b.boot_size} onChange={(e) => upd({ boot_size: e.target.value })}>
                <option value="">{pt.bootPick}</option>{BOOT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </fieldset>}
          <div className="grid grid-cols-[7.5rem_1fr] gap-3 border-t pt-4">
            <div className="space-y-1"><Label htmlFor="aw-zip" className="text-xs font-normal text-muted-foreground">{t.zip}</Label><Input id="aw-zip" inputMode="numeric" autoComplete="postal-code" maxLength={5} value={b.zip} onChange={(e) => upd({ zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} {...err("zip")} /></div>
            <div className="min-w-0 space-y-1"><Label htmlFor="aw-email" className="text-xs font-normal text-muted-foreground">{t.email}</Label><Input id="aw-email" type="email" inputMode="email" autoComplete="email" maxLength={255} value={b.email} onChange={(e) => upd({ email: e.target.value })} {...err("email")} /></div>
          </div>
        </CardContent></Card>
      )}

      {step === "photo" && (
        <Card><CardContent className="space-y-3 p-5">
          {form.has_photo && !photo.url && <p className="flex items-center gap-2 text-sm font-medium" data-testid="aw-photo-on-file"><CheckCircle2 aria-hidden className="h-4 w-4 text-emerald-500" />{t.photoDone}</p>}
          <BiometricPhotoStep lang={lang} consent={photo.consent} onConsent={(v) => { setPhoto({ consent: v, url: v ? photo.url : null }); clear(); }} value={photo.url} onChange={(url) => { setPhoto((ph) => ({ ...ph, url })); clear(); }}
            required={!form.has_photo} consentOnly={consentOnly} note={consentOnly ? t.photoConsentNote : t.photoNote} lockedNote={FLOW_TEXT[lang].bioLocked} upload={profilePhotoUploader(auth)} onUploadingChange={setUploading} />
        </CardContent></Card>
      )}

      {step === "finish" && form.asks.certs && <>
        <p className="text-sm text-muted-foreground">{t.certsHelp}</p>
        <AgencyWorkerExtras auth={auth} lang={lang} initial={extras} sections={["certs"]} onChange={setExtras} />
      </>}
      {step === "finish" && (
        <Card><CardContent className="space-y-1 px-5 py-3 sm:px-6" data-testid="aw-consents">
          {/* Plain compact rows; the full wording is behind "View". The employer acceptance stays last, in fine print, then the Terms line above Submit. */}
          <Agreements lang={lang} idPrefix="aw" divider={false} rows={[
            { key: "location", testId: "aw-location", title: locationQuestion(lang), required: true, checked: confirm.location === true, onChange: (v) => { setConfirm({ ...confirm, location: v ? true : null }); clear(); },
              view: <p>{t.locHelp}</p>, error: rowErr === "location" ? t.locNeed : null },
            { key: "text", testId: "aw-text-consent", title: ag.projectText, required: true, checked: confirm.text, onChange: (v) => { setConfirm({ ...confirm, text: v }); clear(); },
              view: <><p>{textConsent(lang)}</p><p className="mt-2">{t.scope}</p></>, error: rowErr === "text" ? t.consentNeed : null },
            ...(hasEmail ? [{ key: "email", testId: "aw-email-consent", title: ag.projectEmail, required: true, checked: confirm.email, onChange: (v: boolean) => { setConfirm({ ...confirm, email: v }); clear(); },
              view: <><p>{emailConsent(lang)}</p><p className="mt-2">{t.scope}</p></>, error: rowErr === "email" ? t.consentNeed : null }] : []),
            { key: "ack", testId: "employer-acceptance", title: employerAcceptance(lang, agency), required: true, small: true, checked: confirm.ack, onChange: (v) => { setConfirm({ ...confirm, ack: v }); clear(); },
              error: rowErr === "ack" ? t.consentNeed : null },
          ]} />
          <TermsLine lang={lang} action={t.submit} formal />
        </CardContent></Card>
      )}

      {note && <p role="alert" className="text-sm font-medium text-destructive" data-testid="agency-form-note">{note}</p>}
      {step === "you" && nav(() => { const p = basicsProblems(b, gear); setBad(p); if (p.length) { setNote(t.fix); return; } setNote(null); saveYou.mutate(); }, saveYou.isPending)}
      {step === "photo" && nav(() => { if (consentOnly) { if (photo.consent) savePhoto.mutate(); else setNote(t.photoConsentNeed); return; } if (photo.url && photo.consent) { savePhoto.mutate(); return; } if (form.has_photo) { go("finish"); return; } setNote(t.photoNeed); }, savePhoto.isPending || uploading)}
      {/* Not a disabled button: a tap while a required row is unticked points at the first one. */}
      {step === "finish" && nav(() => { const bad = finishProblems(confirm, hasEmail); if (bad.length) { setNote(null); setRowErr(bad[0]); requestAnimationFrame(() => document.querySelector(`[data-item="${bad[0]}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" })); return; } setNote(null); submit.mutate(); }, submit.isPending, t.submit, finishProblems(confirm, hasEmail).length > 0)}
    </div>
  );
}
