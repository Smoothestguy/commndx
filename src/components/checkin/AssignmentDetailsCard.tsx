import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FinishProfileCard } from "@/components/profile/FinishProfileCard";
import { FormattedPhoneInput } from "@/components/form-builder/FormattedPhoneInput";
import { callAssignmentLink } from "@/lib/assignmentLink";
import { PROFILE_TEXT, cleanProfilePatch, missingRequired, patchHasAnswers, type GapKey, type ProfilePatch } from "@/lib/profileGaps";
import { fetchProfileGaps, profilePhotoUploader, saveProfileGaps } from "@/lib/profileUpdateApi";
import { cn } from "@/lib/utils";
import { PPE_ITEMS, missingDetails, type DetailsProfile } from "../../../supabase/functions/_shared/assignmentConfirm";

// The one short form on the worker's assignment page: "A few details", one Save. It asks only for what the profile
// is still missing (the shared profile items, pants sizes, emergency contact). Ride and lodging are asked once, in
// the check-in card, never here. Nothing missing = no card.
type Lang = "en" | "es";
export type DetailsInfo = DetailsProfile & { own_ppe?: string[] | null };
export const DETAILS_TEXT = {
  en: { title: "A few details", help: "Only what we still need from you.", waist: "Pants waist", length: "Pants length", emergency: "Emergency contact", emergencyName: "Their name", emergencyPhone: "Their phone",
    errEmergency: "Enter their name and a 10-digit phone, or leave both empty.", optional: "Optional", ppe: "Safety gear you already have",
    ppeItems: { hard_hat: "Hard hat", vest: "Vest", gloves: "Gloves", safety_glasses: "Safety glasses", steel_toes: "Steel toes" } as Record<string, string>,
    save: "Save", saved: "Saved. See you on site.", problem: "Something went wrong. Please try again." },
  es: { title: "Unos datos", help: "Solo lo que todavía nos falta de ti.", waist: "Cintura del pantalón", length: "Largo del pantalón", emergency: "Contacto de emergencia", emergencyName: "Su nombre", emergencyPhone: "Su teléfono",
    errEmergency: "Escribe su nombre y un teléfono de 10 dígitos, o deja ambos vacíos.", optional: "Opcional", ppe: "Equipo de seguridad que ya tienes",
    ppeItems: { hard_hat: "Casco", vest: "Chaleco", gloves: "Guantes", safety_glasses: "Lentes de seguridad", steel_toes: "Botas con casquillo" } as Record<string, string>,
    save: "Guardar", saved: "Guardado. Nos vemos en el sitio.", problem: "Algo salió mal. Inténtalo de nuevo." },
} as const;

export function AssignmentDetailsCard({ token, lang, profile, onSaved }: { token: string; lang: Lang; profile: DetailsInfo; onSaved: () => void }) {
  const t = DETAILS_TEXT[lang], p = PROFILE_TEXT[lang];
  const qc = useQueryClient();
  const auth = { confirm_token: token }, key = ["profile-gaps", `confirm:${token}`];
  const gapsQ = useQuery({ queryKey: key, retry: false, staleTime: 60_000, queryFn: () => fetchProfileGaps(auth) });
  const [patch, setPatch] = useState<ProfilePatch>({});
  const [own, setOwn] = useState({ pants_waist: "", pants_length: "", emergency_name: "", emergency_phone: "" });
  const [ppe, setPpe] = useState<string[] | null>(null);
  const [invalid, setInvalid] = useState<GapKey[]>([]);
  const [badContact, setBadContact] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(false);
  const need = missingDetails(profile);
  const gear = ppe ?? profile.own_ppe ?? [];
  const contactDigits = own.emergency_phone.replace(/\D/g, "");
  const ownAnswers = !!own.pants_waist || !!own.pants_length || (!!own.emergency_name.trim() && contactDigits.length >= 10) || ppe !== null;
  const save = useMutation({
    mutationFn: async () => {
      let failed: GapKey[] = [];
      if (patchHasAnswers(patch)) {
        const r = await saveProfileGaps(auth, cleanProfilePatch({ ...patch, language: lang }));
        failed = (r.errors ?? []).filter((e): e is GapKey => e === "email" || e === "zip");
        qc.setQueryData(key, (old: typeof gapsQ.data) => (old ? { ...old, gaps: r.gaps } : old));
      }
      if (ownAnswers) {
        await callAssignmentLink({ action: "save", token,
          ...(own.pants_waist ? { pants_waist: own.pants_waist } : {}), ...(own.pants_length ? { pants_length: own.pants_length } : {}), ...(ppe !== null ? { own_ppe: ppe } : {}),
          ...(own.emergency_name.trim() && contactDigits.length >= 10 ? { emergency_name: own.emergency_name.trim(), emergency_phone: contactDigits } : {}) });
      }
      return failed;
    },
    onSuccess: (failed) => {
      setInvalid(failed); setSaved(failed.length === 0);
      setPatch((x) => (failed.includes("email") ? { email: x.email } : {}));
      setOwn({ pants_waist: "", pants_length: "", emergency_name: "", emergency_phone: "" }); setPpe(null);
      onSaved();
    },
  });
  if (gapsQ.isLoading) return null;
  const gaps = gapsQ.data?.gaps ?? [];
  const done = <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 text-sm font-medium" data-testid="details-saved"><CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" />{t.saved}</p>;
  if (!gaps.length && !need.waist && !need.length && !need.emergency) return saved ? done : null;
  const submit = () => {
    const missing = missingRequired(gaps, patch).filter(() => patchHasAnswers(patch) || !ownAnswers);
    const half = need.emergency && (!!own.emergency_name.trim() || contactDigits.length > 0) && !(own.emergency_name.trim() && contactDigits.length >= 10);
    setInvalid(missing); setBadContact(half); setSaved(false);
    if (missing.length || half) return;
    save.mutate();
  };
  const num = (id: string, label: string, k: "pants_waist" | "pants_length", ph: string) => (
    <div className="space-y-1"><Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="numeric" maxLength={2} placeholder={ph} className="h-11" value={own[k]} onChange={(e) => { setOwn({ ...own, [k]: e.target.value.replace(/\D/g, "") }); setSaved(false); }} /></div>
  );
  return (
    <Card><CardContent className="space-y-5 p-5" data-testid="details-card">
      <div><h2 className="text-lg font-semibold">{t.title}</h2><p className="text-sm text-muted-foreground">{t.help}</p></div>
      <FinishProfileCard bare showHeader={false} gaps={gaps} lang={lang} value={patch} onChange={(x) => { setPatch(x); setSaved(false); }} invalid={invalid} upload={profilePhotoUploader(auth)} onUploadingChange={setUploading} />
      {(need.waist || need.length) && <div className="grid grid-cols-2 gap-3">
        {need.waist && num("details-waist", t.waist, "pants_waist", "34")}
        {need.length && num("details-length", t.length, "pants_length", "32")}
      </div>}
      {need.emergency && <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{t.emergency}</legend>
        <div className="space-y-1"><Label htmlFor="details-ec-name">{t.emergencyName}</Label>
          <Input id="details-ec-name" autoComplete="off" maxLength={120} className="h-11" value={own.emergency_name} onChange={(e) => { setOwn({ ...own, emergency_name: e.target.value }); setBadContact(false); setSaved(false); }} /></div>
        <FormattedPhoneInput id="details-ec-phone" label={t.emergencyPhone} value={own.emergency_phone} onChange={(v) => { setOwn({ ...own, emergency_phone: v }); setBadContact(false); setSaved(false); }} />
        {badContact && <p role="alert" className="text-sm font-medium text-destructive">{t.errEmergency}</p>}
      </fieldset>}
      <details className="group rounded-md border" data-testid="details-optional">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium">{t.optional}: {t.ppe}<ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" /></summary>
        <div role="group" aria-label={t.ppe} className="flex flex-wrap gap-2 px-3 pb-3">
          {PPE_ITEMS.map((item) => { const on = gear.includes(item); return (
            <button key={item} type="button" aria-pressed={on} onClick={() => { setPpe(on ? gear.filter((x) => x !== item) : [...gear, item]); setSaved(false); }}
              className={cn("min-h-11 rounded-full border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary bg-primary text-black" : "border-input")}>{t.ppeItems[item]}</button>
          ); })}
        </div>
      </details>
      {invalid.length > 0 && !invalid.every((k) => k === "email" || k === "zip") && <p role="alert" className="text-sm font-medium text-destructive">{p.errRequired}</p>}
      {save.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
      <Button size="lg" className="h-12 w-full text-base font-semibold text-black" disabled={save.isPending || uploading || (!patchHasAnswers(patch) && !ownAnswers)} onClick={submit} data-testid="details-save">
        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.save}
      </Button>
      {saved && <p role="status" className="text-sm font-medium text-emerald-500">{t.saved}</p>}
    </CardContent></Card>
  );
}
