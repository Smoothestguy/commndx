import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Loader2, Lock, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChipGroup } from "@/components/apply/ChipGroup";
import { Agreements, type AgreementRow } from "@/components/profile/Agreements";
import { FormattedPhoneInput } from "@/components/form-builder/FormattedPhoneInput";
import { AGREEMENT_TEXT, bioConsentRequired, detailsMissing, detailsShown } from "@/lib/agreements";
import { FLOW_TEXT } from "@/lib/applyFlow";
import { callAssignmentLink } from "@/lib/assignmentLink";
import { PROFILE_TEXT, cleanProfilePatch, patchHasAnswers, type GapKey, type ProfilePatch } from "@/lib/profileGaps";
import { fetchProfileGaps, profilePhotoUploader, saveProfileGaps } from "@/lib/profileUpdateApi";
import { cn } from "@/lib/utils";
import { SHIRT_SIZES, missingDetails, type DetailsProfile } from "../../../supabase/functions/_shared/assignmentConfirm";

// The one short form on the worker's assignment page: "A few details", one button. Two sections, only for what the
// profile is still missing: "Your details" (gender, shirt size, emergency contact) and "Agreements" (one row per consent).
// Not asked here: boot size, pants sizes, safety gear, ride and lodging.
type Lang = "en" | "es";
export type DetailsInfo = DetailsProfile;
export const DETAILS_TEXT = {
  en: { title: "A few details", help: "Only what we still need from you.", gate: "Accept the agreements to continue to your check-in.", yours: "Your details",
    emergency: "Emergency contact", emergencyName: "Their name", emergencyPhone: "Their phone", errEmergency: "Enter their name and a 10-digit phone, or leave both empty.",
    pick: "Choose one to continue.", photoLocked: "Tick the photo consent under Agreements first.", errNothing: "Answer at least one item to save.",
    save: "Save and continue", saved: "Saved. See you on site.", problem: "Something went wrong. Please try again." },
  es: { title: "Unos datos", help: "Solo lo que todavía nos falta de ti.", gate: "Acepta los acuerdos para continuar con tu confirmación.", yours: "Tus datos",
    emergency: "Contacto de emergencia", emergencyName: "Su nombre", emergencyPhone: "Su teléfono", errEmergency: "Escribe su nombre y un teléfono de 10 dígitos, o deja ambos vacíos.",
    pick: "Elige una opción para continuar.", photoLocked: "Primero marca el consentimiento de la foto en Acuerdos.", errNothing: "Responde al menos un dato para guardar.",
    save: "Guardar y continuar", saved: "Guardado. Nos vemos en el sitio.", problem: "Algo salió mal. Inténtalo de nuevo." },
} as const;
const H3 = "text-base font-semibold leading-tight";
const ALERT = "mt-1 text-[13px] font-medium text-destructive";

/** Photo capture without a frame of its own: locked until the photo consent row under Agreements is ticked. */
function PhotoRow({ lang, consent, value, onChange, upload, onBusy, error }: { lang: Lang; consent: boolean; value?: string; onChange: (url?: string) => void; upload: (f: File) => Promise<string>; onBusy: (b: boolean) => void; error?: string | null }) {
  const f = FLOW_TEXT[lang], t = DETAILS_TEXT[lang];
  const cam = useRef<HTMLInputElement>(null), file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const handle = async (x?: File | null) => {
    if (!x || !consent) return;
    setBusy(true); setFailed(false); onBusy(true);
    try { const ref = await upload(x); setPreview(URL.createObjectURL(x)); onChange(ref); }
    catch { setFailed(true); }
    finally { setBusy(false); onBusy(false); if (cam.current) cam.current.value = ""; if (file.current) file.current.value = ""; }
  };
  return (
    <div data-item="photo" className="scroll-mt-24 space-y-2">
      <p className="text-sm font-medium leading-snug">{f.identityTitle}</p>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
          {value && preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : consent ? <Camera aria-hidden className="h-5 w-5 text-muted-foreground" /> : <Lock aria-hidden className="h-5 w-5 text-muted-foreground" />}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={!consent || busy} onClick={() => cam.current?.click()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}{busy ? f.uploading : value ? f.changePhoto : f.takePhoto}
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" disabled={!consent || busy} onClick={() => file.current?.click()}><Upload className="mr-2 h-4 w-4" />{f.uploadPhoto}</Button>
        </div>
      </div>
      <input ref={cam} type="file" accept="image/*" capture="user" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => handle(e.target.files?.[0])} />
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => handle(e.target.files?.[0])} />
      <p className="text-xs text-muted-foreground">{consent ? f.photoHelp : t.photoLocked}</p>
      {failed && <p role="alert" className={ALERT}>{f.uploadFailed}</p>}
      {error && <p role="alert" className={ALERT}>{error}</p>}
    </div>
  );
}

export function AssignmentDetailsCard({ token, lang, profile, onSaved, gate = false }: { token: string; lang: Lang; profile: DetailsInfo; onSaved: () => void; /** Terms are still open: the check-in waits for this card. */ gate?: boolean }) {
  const t = DETAILS_TEXT[lang], p = PROFILE_TEXT[lang], f = FLOW_TEXT[lang], a = AGREEMENT_TEXT[lang];
  const qc = useQueryClient();
  const auth = { confirm_token: token }, key = ["profile-gaps", `confirm:${token}`];
  const gapsQ = useQuery({ queryKey: key, retry: false, staleTime: 60_000, queryFn: () => fetchProfileGaps(auth) });
  const [patch, setPatch] = useState<ProfilePatch>({});
  const [contact, setContact] = useState({ name: "", phone: "" });
  const [flag, setFlag] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const needContact = missingDetails(profile).emergency;
  const name = contact.name.trim(), digits = contact.phone.replace(/\D/g, "");
  const contactOk = needContact && !!name && digits.length >= 10;
  const point = (k: string) => { setFlag(k); requestAnimationFrame(() => root.current?.querySelector(`[data-item="${k}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" })); };
  const save = useMutation({
    mutationFn: async () => {
      let bad: GapKey[] = [];
      if (patchHasAnswers(patch)) {
        const r = await saveProfileGaps(auth, cleanProfilePatch({ ...patch, language: lang }));
        bad = (r.errors ?? []).filter((e): e is GapKey => e === "zip");
        qc.setQueryData(key, (old: typeof gapsQ.data) => (old ? { ...old, gaps: r.gaps } : old));
      }
      if (contactOk) await callAssignmentLink({ action: "save", token, emergency_name: name, emergency_phone: digits });
      return bad;
    },
    onSuccess: (bad) => {
      setPatch({}); setContact({ name: "", phone: "" }); setSaved(bad.length === 0);
      if (bad.length) point("zip"); else { setFlag(null); window.scrollTo({ top: 0, behavior: "smooth" }); }
      onSaved();
    },
  });
  if (gapsQ.isLoading) return null;
  const gaps = detailsShown(gapsQ.data?.gaps ?? []);
  const has = (k: GapKey) => gaps.some((g) => g.gap === k);
  const done = <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 text-sm font-medium" data-testid="details-saved"><CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" />{t.saved}</p>;
  if (!gaps.length && !needContact) return saved ? done : null;

  const set = (x: Partial<ProfilePatch>) => { setPatch((old) => ({ ...old, ...x })); setFlag(null); setSaved(false); };
  const halfContact = needContact && (!!name || digits.length > 0) && !contactOk;
  // The first thing still in the way, in the order shown: details, emergency contact, then agreements.
  const firstMissing = (): string | null => {
    const missing = detailsMissing(gaps, patch), agree: GapKey[] = ["terms", "biometric_consent"];
    return missing.find((k) => !agree.includes(k)) ?? (halfContact ? "emergency" : null) ?? missing.find((k) => agree.includes(k)) ?? (!patchHasAnswers(patch) && !contactOk ? "nothing" : null);
  };
  const blocked = firstMissing();
  const submit = () => { if (save.isPending || uploading) return; if (blocked) { point(blocked); return; } save.mutate(); };
  const err = (k: string, text: string) => flag === k && <p role="alert" className={ALERT}>{text}</p>;
  const linkCls = "inline-block";
  const rows = ([
    has("terms") && { key: "terms", title: a.terms, required: true, checked: !!patch.terms, onChange: (v: boolean) => set({ terms: v }), error: flag === "terms" ? a.need : null,
      view: <><p>{a.termsView}</p><p className="mt-2 flex flex-wrap gap-x-4 gap-y-1"><a href="/legal/terms" target="_blank" rel="noopener noreferrer" className={linkCls}>{f.terms}</a><a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className={linkCls}>{f.privacy}</a></p></> },
    (has("biometric_consent") || has("photo")) && { key: "biometric_consent", title: a.bio, required: bioConsentRequired(gaps, patch), checked: !!patch.biometric_consent, error: flag === "biometric_consent" ? a.need : null,
      onChange: (v: boolean) => set({ biometric_consent: v, ...(v ? {} : { photo_url: undefined }) }),
      view: <><p>{f.bioConsent}</p><p className="mt-2"><a href="/legal/biometric" target="_blank" rel="noopener noreferrer" className={linkCls}>{f.bioNotice}</a></p></> },
    has("sms_consent") && { key: "sms_consent", title: a.sms, checked: !!patch.sms_consent, onChange: (v: boolean) => set({ sms_consent: v }), view: <p>{f.smsDisclosure}</p> },
  ] as (AgreementRow | false)[]).filter(Boolean) as AgreementRow[];
  const details = has("sex") || has("shirt_size") || has("zip") || has("photo") || needContact;

  return (
    <Card><CardContent ref={root} className="space-y-6 p-5 sm:p-6" data-testid="details-card">
      <div className="space-y-1"><h2 className="text-lg font-semibold leading-tight">{t.title}</h2><p className="text-sm text-muted-foreground">{gate ? t.gate : t.help}</p></div>
      {details && <section aria-labelledby="details-yours" className="space-y-4">
        <h3 id="details-yours" className={H3}>{t.yours}</h3>
        {(has("sex") || has("shirt_size")) && <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:gap-8">
          {has("sex") && <div data-item="sex" className="scroll-mt-24">
            <ChipGroup label={p.sex} value={patch.gender ?? ""} onChange={(v) => set({ gender: v === "male" || v === "female" ? v : undefined })} options={[{ value: "male", label: p.male }, { value: "female", label: p.female }]} />
            {err("sex", t.pick)}
          </div>}
          {has("shirt_size") && <div data-item="shirt_size" className="scroll-mt-24">
            <ChipGroup compact label={p.shirt} value={patch.shirt_size ?? ""} onChange={(v) => set({ shirt_size: v || undefined })} options={SHIRT_SIZES.map((s) => ({ value: s, label: s }))} />
            {err("shirt_size", t.pick)}
          </div>}
        </div>}
        {has("zip") && <div data-item="zip" className="scroll-mt-24 space-y-1.5">
          <Label htmlFor="details-zip">{p.zip}</Label>
          <Input id="details-zip" inputMode="numeric" autoComplete="postal-code" maxLength={5} className="h-11 max-w-40" value={patch.zip ?? ""} onChange={(e) => set({ zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} aria-invalid={flag === "zip" || undefined} />
          {flag === "zip" ? <p role="alert" className={ALERT}>{p.errZip}</p> : <p className="text-xs text-muted-foreground">{p.zipHelp}</p>}
        </div>}
        {has("photo") && <PhotoRow lang={lang} consent={!!patch.biometric_consent} value={patch.photo_url} onChange={(url) => set({ photo_url: url })} upload={profilePhotoUploader(auth)} onBusy={setUploading} error={flag === "photo" ? f.errPhotoRequired : null} />}
        {needContact && <fieldset data-item="emergency" className="scroll-mt-24 space-y-2">
          <legend className="text-sm font-medium leading-snug">{t.emergency}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="details-ec-name">{t.emergencyName}</Label>
              <Input id="details-ec-name" autoComplete="off" maxLength={120} className="h-11" value={contact.name} onChange={(e) => { setContact({ ...contact, name: e.target.value }); setFlag(null); setSaved(false); }} /></div>
            <FormattedPhoneInput id="details-ec-phone" label={t.emergencyPhone} value={contact.phone} onChange={(v) => { setContact({ ...contact, phone: v }); setFlag(null); setSaved(false); }} />
          </div>
          {err("emergency", t.errEmergency)}
        </fieldset>}
      </section>}
      {details && rows.length > 0 && <hr className="border-border" />}
      <Agreements lang={lang} rows={rows} idPrefix="details-agree"
        onAll={(v) => set({ ...(has("terms") ? { terms: v } : {}), ...(has("biometric_consent") || has("photo") ? { biometric_consent: v, ...(v ? {} : { photo_url: undefined }) } : {}), ...(has("sms_consent") ? { sms_consent: v } : {}) })} />
      <div className="space-y-2" data-item="nothing">
        {err("nothing", t.errNothing)}
        {save.isError && <p role="alert" className={ALERT}>{t.problem}</p>}
        {/* Not a disabled button: a tap while something is missing points at the first missing item. */}
        <Button size="lg" type="button" aria-disabled={!!blocked || save.isPending || uploading} className={cn("h-12 w-full text-base font-semibold text-black", (blocked || uploading) && "opacity-50")} onClick={submit} data-testid="details-save">
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.save}
        </Button>
        {saved && <p role="status" className="text-sm font-medium text-emerald-500">{t.saved}</p>}
      </div>
    </CardContent></Card>
  );
}
