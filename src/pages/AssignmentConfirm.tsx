import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, MapPin, Navigation } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ChipGroup } from "@/components/apply/ChipGroup";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { FinishProfilePanel } from "@/components/profile/FinishProfilePanel";
import { FormattedPhoneInput } from "@/components/form-builder/FormattedPhoneInput";
import { usePublicLang } from "@/lib/publicLang";
import { LinkGate } from "@/components/link/LinkGate";
import { isLocked, readDevices, type LinkLock } from "@/lib/linkGate";
import { type ApplyLang } from "@/lib/applyPage";
import { CompanyTextLink } from "@/components/contact/TextUs";
import { PPE_ITEMS, SHIRT_SIZES } from "../../supabase/functions/_shared/assignmentConfirm";
import { cn } from "@/lib/utils";

// Public page behind the personal link in an assignment text. A link can be forwarded, so by itself it shows
// only the site, role and report time with "Continue as •••-1234"; the name, address, sizes, emergency contact
// and every action need the code sent to the worker's phone, entered once on this device.
type Shift = { key: "day" | "night"; start: string; end: string };
type Info = {
  ok: true; first_name: string; location: { name: string; address: string }; role: string | null; report: string | null; report_at?: string | null; zone?: string; shifts: Shift[];
  checkin?: Checkin | null;
  status: "sent" | "opened" | "confirmed" | "declined"; shift_choice: "day" | "night" | null; needs_ride: boolean | null; info_saved: boolean;
  profile: { shirt_size: string | null; pants_waist: string | null; pants_length: string | null; boot_size: string | null; own_ppe: string[]; emergency_name: string; emergency_phone: string };
};

type Checkin = { status: "booked" | "checked_in" | "cant_make_it" | "unassigned_no_checkin" | "kept" | "not_required"; deadline: string; deadline_at: string; start_at: string;
  needs_ride: boolean | null; needs_lodging: boolean | null; on_my_way_at: string | null; eta_minutes: number | null; back_requested: boolean; needs_onboarding: boolean };

type Locked = LinkLock & { ok: true; location: { name: string; city?: string }; role: string | null; report: string | null; report_at?: string | null; zone?: string };

const TEXT = {
  en: {
    title: "Your assignment", lockedTitle: "Assignment", seoDescription: "Confirm your Fairfield Response Group assignment.", hi: (n: string) => `Hi ${n}, you're assigned to`, report: "Report", role: "Role", shift: "Shift", day: "Day", night: "Night", pickShift: "Which shift will you work?",
    confirm: "Confirm I received this", confirmed: "Confirmed — thank you", errShift: "Pick your shift first.",
    infoTitle: "Quick info", infoHelp: "Optional, and saved for next time.", shirt: "Shirt size", waist: "Pants waist", length: "Pants length", boot: "Boot size",
    ppe: "Safety gear you already have", ppeItems: { hard_hat: "Hard hat", vest: "Vest", gloves: "Gloves", safety_glasses: "Safety glasses", steel_toes: "Steel toes" } as Record<string, string>,
    ride: "Do you need a ride to the site?", yes: "Yes", no: "No", emergency: "Emergency contact", emergencyName: "Their name", emergencyPhone: "Their phone",
    save: "Save", saved: "Saved. See you on site.", cant: "I can't make it", cantTitle: "Can't make it?", cantHelp: "Tell us so we can fill your spot. A reason helps but is optional.", reason: "Reason (optional)",
    cantSend: "Tell the office I can't make it", cancel: "Never mind", declined: "Thanks for telling us. The office has been notified that you can't make it.", declinedCall: "Changed your mind? Call",
    ciTitle: "Check in for your first day", ciBy: "Check in by", ciComing: "I'm coming", ciDone: "You're checked in. See you on site.", ciRide: "I need a ride", ciLodging: "I need lodging",
    ciWarn: "If you don't check in by the deadline, you will be unassigned from the project.", ciOnboarding: "Finish your onboarding first. Use the onboarding link we sent you, then come back and check in.",
    omw: "On my way", omwAsk: "How long until you arrive?", omwMin: "min", omwSent: (m: number) => `Thanks. We told the site you're about ${m} minutes away.`,
    unTitle: "You were unassigned from the project", unBody: "We did not get your check-in before the deadline, so your spot was opened up.", unAsk: "Request to be put back", unAsked: "Request sent. A manager will review it and contact you.",
    expired: "This link is no longer active.", notFound: "We couldn't find this link.", problem: "Something went wrong. Please try again.", call: "Questions? Text us at", retry: "Try again",
  },
  es: {
    title: "Tu asignación", lockedTitle: "Asignación", seoDescription: "Confirma tu asignación con Fairfield Response Group.", hi: (n: string) => `Hola ${n}, estás asignado a`, report: "Preséntate", role: "Puesto", shift: "Turno", day: "Día", night: "Noche", pickShift: "¿Qué turno vas a trabajar?",
    confirm: "Confirmo que lo recibí", confirmed: "Confirmado — gracias", errShift: "Elige tu turno primero.",
    infoTitle: "Datos rápidos", infoHelp: "Opcional; se guarda para la próxima vez.", shirt: "Talla de camisa", waist: "Cintura del pantalón", length: "Largo del pantalón", boot: "Talla de botas",
    ppe: "Equipo de seguridad que ya tienes", ppeItems: { hard_hat: "Casco", vest: "Chaleco", gloves: "Guantes", safety_glasses: "Lentes de seguridad", steel_toes: "Botas con casquillo" } as Record<string, string>,
    ride: "¿Necesitas transporte al sitio?", yes: "Sí", no: "No", emergency: "Contacto de emergencia", emergencyName: "Su nombre", emergencyPhone: "Su teléfono",
    save: "Guardar", saved: "Guardado. Nos vemos en el sitio.", cant: "No puedo ir", cantTitle: "¿No puedes ir?", cantHelp: "Avísanos para cubrir tu lugar. El motivo ayuda, pero es opcional.", reason: "Motivo (opcional)",
    cantSend: "Avisar a la oficina que no puedo ir", cancel: "Mejor no", declined: "Gracias por avisar. La oficina ya sabe que no puedes ir.", declinedCall: "¿Cambiaste de opinión? Llama al",
    ciTitle: "Confirma tu primer día", ciBy: "Confirma antes de", ciComing: "Voy a ir", ciDone: "Asistencia confirmada. Nos vemos en el sitio.", ciRide: "Necesito transporte", ciLodging: "Necesito hospedaje",
    ciWarn: "Si no confirmas antes de la hora límite, quedarás sin asignar del proyecto.", ciOnboarding: "Primero termina tu registro. Usa el enlace de registro que te enviamos y luego vuelve a confirmar.",
    omw: "Voy en camino", omwAsk: "¿Cuánto falta para que llegues?", omwMin: "min", omwSent: (m: number) => `Gracias. Avisamos al sitio que llegas en unos ${m} minutos.`,
    unTitle: "Quedaste sin asignar del proyecto", unBody: "No recibimos tu confirmación antes de la hora límite, así que tu lugar quedó disponible.", unAsk: "Pedir que me regresen", unAsked: "Solicitud enviada. Un gerente la revisará y te contactará.",
    expired: "Este enlace ya no está activo.", notFound: "No encontramos este enlace.", problem: "Algo salió mal. Inténtalo de nuevo.", call: "¿Preguntas? Envíanos un mensaje al", retry: "Intentar de nuevo",
  },
} as const;

const mil = (t: string) => t.replace(":", "");
/** "Fri, Dec 11 · 0700 CST" in the site's own timezone; null when the browser cannot format it. */
function reportText(info: { report_at?: string | null; zone?: string }, lang: ApplyLang): string | null {
  if (!info.report_at || !info.zone) return null;
  try {
    const d = new Date(info.report_at), locale = lang === "es" ? "es-US" : "en-US";
    const day = new Intl.DateTimeFormat(locale, { timeZone: info.zone, weekday: "short", month: "short", day: "numeric" }).format(d);
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: info.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" }).formatToParts(d);
    const v = (k: string) => parts.find((x) => x.type === k)?.value ?? "";
    return `${day} · ${v("hour")}${v("minute")} ${v("timeZoneName")}`;
  } catch { return null; }
}
async function call(body: Record<string, unknown>) {
  // This browser's remembered device keys ride along; the link alone unlocks nothing personal.
  const { data, error } = await supabase.functions.invoke("assignment-confirm", { body: { ...body, devices: readDevices() } });
  if (error) {
    let code = "unavailable";
    try { code = (await (error as any).context?.json?.())?.error ?? code; } catch { /* keep default */ }
    throw new Error(code);
  }
  return data;
}

export default function AssignmentConfirm() {
  const { token = "" } = useParams<{ token: string }>();
  const qc = useQueryClient();
  const { lang, setLang } = usePublicLang();
  const t = TEXT[lang];
  const q = useQuery({ queryKey: ["assignment-confirm", token], enabled: token.length >= 20, retry: false, queryFn: () => call({ action: "get", token }) as Promise<Info | Locked> });
  const [shift, setShift] = useState<"day" | "night" | "">("");
  const [shiftError, setShiftError] = useState(false);
  const [gear, setGear] = useState({ shirt_size: "", pants_waist: "", pants_length: "", boot_size: "", own_ppe: [] as string[], needs_ride: null as boolean | null, emergency_name: "", emergency_phone: "" });
  const [savedInfo, setSavedInfo] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const locked = isLocked(q.data) ? q.data : null;
  const info = q.data && !isLocked(q.data) ? q.data : undefined;
  useEffect(() => {
    if (!info) return;
    setShift(info.shift_choice ?? "");
    setGear({ shirt_size: info.profile.shirt_size ?? "", pants_waist: info.profile.pants_waist ?? "", pants_length: info.profile.pants_length ?? "", boot_size: info.profile.boot_size ?? "",
      own_ppe: info.profile.own_ppe ?? [], needs_ride: info.needs_ride, emergency_name: info.profile.emergency_name ?? "", emergency_phone: (info.profile.emergency_phone ?? "").replace(/\D/g, "").slice(-10) });
  }, [info]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["assignment-confirm", token] });
  const receive = useMutation({ mutationFn: () => call({ action: "receive", token, shift: shift || undefined }), onSuccess: refresh });
  const save = useMutation({ mutationFn: () => call({ action: "save", token, ...gear }), onSuccess: () => { setSavedInfo(true); void refresh(); } });
  const [needs, setNeeds] = useState({ ride: false, lodging: false });
  const checkIn = useMutation({ mutationFn: () => call({ action: "checkin", token, needs_ride: needs.ride, needs_lodging: needs.lodging }), onSuccess: refresh });
  const onMyWay = useMutation({ mutationFn: (eta: number) => call({ action: "on_my_way", token, eta_minutes: eta }), onSuccess: refresh });
  const askBack = useMutation({ mutationFn: () => call({ action: "request_back", token }), onSuccess: refresh });
  const decline = useMutation({ mutationFn: () => call({ action: "decline", token, reason: reason.trim() || undefined }), onSuccess: () => { setDeclining(false); void refresh(); } });

  const toggle = <ApplyLanguageToggle lang={lang} onChange={setLang} />;
  const phoneLink = <CompanyTextLink />;
  const shell = (children: React.ReactNode) => (
    <>
      <SEO title={t.title} description={t.seoDescription} noIndex />
      <main lang={lang} className="min-h-screen bg-background px-4 py-6">
        <AutoSpanish />
        <div className="mx-auto max-w-md space-y-4">
          <header className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">Fairfield Response Group</p>
            {toggle}
          </header>
          {children}
          <p className="pb-4 text-center text-xs text-muted-foreground">{t.call} {phoneLink}</p>
        </div>
      </main>
    </>
  );

  if (q.isLoading) return shell(<div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>);
  // Before the code: the job only (site, city, role, report time) and one button.
  if (locked) {
    return shell(
      <Card><CardContent className="space-y-4 p-5" data-testid="confirm-locked">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{t.lockedTitle}</p>
          <h1 className="text-2xl font-bold leading-tight">{locked.location.name}</h1>
          {locked.location.city && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin aria-hidden className="h-4 w-4 shrink-0" />{locked.location.city}</p>}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {locked.report && <><dt className="text-muted-foreground">{t.report}</dt><dd className="font-medium">{reportText(locked, lang) ?? locked.report}</dd></>}
          {locked.role && <><dt className="text-muted-foreground">{t.role}</dt><dd className="font-medium">{locked.role}</dd></>}
        </dl>
        <LinkGate kind="confirm" token={token} lang={lang} lock={locked} onVerified={() => { void refresh(); }} />
      </CardContent></Card>,
    );
  }
  if (q.error || !info) {
    const code = (q.error as Error | null)?.message;
    return shell(<Card><CardContent className="space-y-3 p-5 text-center" data-testid="confirm-unavailable">
      <h1 className="text-lg font-semibold">{code === "expired" || code === "declined" ? t.expired : code === "not_found" || token.length < 20 ? t.notFound : t.problem}</h1>
      {code !== "expired" && code !== "not_found" && token.length >= 20 && <Button variant="outline" onClick={() => q.refetch()}>{t.retry}</Button>}
    </CardContent></Card>);
  }

  const ci = info.checkin ?? null;
  const deadlineText = ci ? reportText({ report_at: ci.deadline_at, zone: info.zone }, lang) ?? ci.deadline : "";
  // Someone unassigned for not checking in sees only the notice and the way back.
  if (ci?.status === "unassigned_no_checkin") {
    return shell(<Card><CardContent className="space-y-3 p-5" data-testid="checkin-unassigned">
      <h1 className="text-xl font-bold leading-tight">{t.unTitle}</h1>
      <p className="text-sm font-medium">{info.location.name}</p>
      <p className="text-sm text-muted-foreground">{t.unBody}</p>
      {ci.back_requested
        ? <p role="status" className="rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 text-sm font-medium">{t.unAsked}</p>
        : <Button size="lg" className="h-12 w-full text-base font-semibold text-black" disabled={askBack.isPending} onClick={() => askBack.mutate()} data-testid="checkin-request-back">{askBack.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.unAsk}</Button>}
      {askBack.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
    </CardContent></Card>);
  }
  const startMs = ci ? Date.parse(ci.start_at) : 0;
  const canOnMyWay = !!ci && ["checked_in", "kept", "not_required"].includes(ci.status) && Date.now() >= startMs - 12 * 3600_000 && Date.now() <= startMs + 6 * 3600_000;
  const confirmed = info.status === "confirmed";
  const shiftLabel = (s: Shift) => `${s.key === "day" ? t.day : t.night} ${mil(s.start)}–${mil(s.end)}`;
  const chosen = info.shifts.find((s) => s.key === (info.shift_choice ?? "day"));

  return shell(
    <>
      <Card>
        <CardContent className="space-y-3 p-5">
          <p className="text-sm text-muted-foreground">{t.hi(info.first_name)}</p>
          <h1 className="text-2xl font-bold leading-tight">{info.location.name}</h1>
          {info.location.address && (
            <a className="flex items-start gap-1.5 text-sm text-primary underline-offset-2 hover:underline" target="_blank" rel="noopener noreferrer"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(info.location.address)}`}>
              <MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />{info.location.address}
            </a>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {info.report && <><dt className="text-muted-foreground">{t.report}</dt><dd className="font-medium" data-testid="confirm-report">{reportText(info, lang) ?? info.report}</dd></>}
            {info.role && <><dt className="text-muted-foreground">{t.role}</dt><dd className="font-medium">{info.role}</dd></>}
            {(info.shifts.length === 1 || confirmed) && chosen && <><dt className="text-muted-foreground">{t.shift}</dt><dd className="font-medium" data-testid="confirm-shift">{shiftLabel(chosen)}</dd></>}
          </dl>
        </CardContent>
      </Card>

      {ci?.status === "booked" && info.status !== "declined" && (
        <Card className="border-primary"><CardContent className="space-y-4 p-5" data-testid="checkin-card">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">{t.ciTitle}</h2>
            <p className="flex items-center gap-1.5 text-sm"><Clock aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="text-muted-foreground">{t.ciBy}</span> <span className="font-semibold" data-testid="checkin-deadline">{deadlineText}</span></p>
          </div>
          {ci.needs_onboarding ? <p role="alert" className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm font-medium">{t.ciOnboarding}</p> : <>
            <div className="flex flex-wrap gap-2">
              {([["ride", t.ciRide], ["lodging", t.ciLodging]] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={needs[k]} onClick={() => setNeeds({ ...needs, [k]: !needs[k] })}
                  className={cn("min-h-11 rounded-full border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", needs[k] ? "border-primary bg-primary text-black" : "border-input")}>{label}</button>
              ))}
            </div>
            <Button size="lg" className="h-14 w-full text-lg font-semibold text-black" disabled={checkIn.isPending} onClick={() => checkIn.mutate()} data-testid="checkin-coming">
              {checkIn.isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}{t.ciComing}
            </Button>
          </>}
          <p className="text-xs text-muted-foreground">{t.ciWarn}</p>
          {checkIn.isError && <p role="alert" className="text-sm font-medium text-destructive">{(checkIn.error as Error)?.message === "onboarding_required" ? t.ciOnboarding : t.problem}</p>}
        </CardContent></Card>
      )}
      {ci?.status === "checked_in" && (
        <p className="flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 font-medium" data-testid="checkin-done"><CheckCircle2 aria-hidden className="h-5 w-5 text-emerald-400" />{t.ciDone}</p>
      )}
      {canOnMyWay && info.status !== "declined" && (
        <Card><CardContent className="space-y-3 p-5" data-testid="checkin-omw">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Navigation aria-hidden className="h-5 w-5" />{t.omw}</h2>
          {ci?.on_my_way_at && ci.eta_minutes != null
            ? <p role="status" className="text-sm font-medium">{t.omwSent(ci.eta_minutes)}</p>
            : <><p className="text-sm text-muted-foreground">{t.omwAsk}</p>
              <div className="grid grid-cols-4 gap-2">{[15, 30, 45, 60].map((m) => <Button key={m} variant="outline" className="min-h-12" disabled={onMyWay.isPending} onClick={() => onMyWay.mutate(m)}>{m} {t.omwMin}</Button>)}</div></>}
          {onMyWay.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        </CardContent></Card>
      )}

      {info.status === "declined" ? (
        <Card><CardContent className="space-y-2 p-5" data-testid="confirm-declined">
          <p className="font-medium">{t.declined}</p>
          <p className="text-sm text-muted-foreground">{t.declinedCall} {phoneLink}</p>
        </CardContent></Card>
      ) : ci?.status === "booked" && info.shifts.length < 2 ? null : !confirmed ? (
        <Card><CardContent className="space-y-4 p-5">
          {info.shifts.length > 1 && (
            <div className={cn(shiftError && "rounded-lg border-2 border-destructive p-3")}>
              <ChipGroup label={t.pickShift} value={shift} onChange={(v) => { setShift(v as "day" | "night" | ""); setShiftError(false); }}
                options={info.shifts.map((s) => ({ value: s.key, label: shiftLabel(s) }))} />
              {shiftError && <p role="alert" className="mt-2 text-sm font-medium text-destructive">{t.errShift}</p>}
            </div>
          )}
          <Button size="lg" className="h-14 w-full text-lg font-semibold text-black" disabled={receive.isPending} data-testid="confirm-received"
            onClick={() => { if (info.shifts.length > 1 && !shift) { setShiftError(true); return; } receive.mutate(); }}>
            {receive.isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}{t.confirm}
          </Button>
          {receive.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        </CardContent></Card>
      ) : (
        <>
          {!ci || !["booked", "checked_in"].includes(ci.status) ? <p className="flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 font-medium" data-testid="confirm-done">
            <CheckCircle2 aria-hidden className="h-5 w-5 text-emerald-400" />{t.confirmed}
          </p> : null}
          {/* After confirming receipt: only what this worker's profile is still missing (same card as everywhere else). */}
          <FinishProfilePanel auth={{ confirm_token: token }} cacheKey={`confirm:${token}`} lang={lang} />
          <Card><CardContent className="space-y-5 p-5">
            <div><h2 className="text-lg font-semibold">{t.infoTitle}</h2><p className="text-sm text-muted-foreground">{t.infoHelp}</p></div>
            <ChipGroup label={t.shirt} value={gear.shirt_size} onChange={(v) => setGear({ ...gear, shirt_size: v })} options={SHIRT_SIZES.map((s) => ({ value: s, label: s }))} />
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1"><Label htmlFor="gear-waist">{t.waist}</Label><Input id="gear-waist" inputMode="numeric" maxLength={2} placeholder="34" className="h-11" value={gear.pants_waist} onChange={(e) => setGear({ ...gear, pants_waist: e.target.value.replace(/\D/g, "") })} /></div>
              <div className="space-y-1"><Label htmlFor="gear-length">{t.length}</Label><Input id="gear-length" inputMode="numeric" maxLength={2} placeholder="32" className="h-11" value={gear.pants_length} onChange={(e) => setGear({ ...gear, pants_length: e.target.value.replace(/\D/g, "") })} /></div>
              <div className="space-y-1"><Label htmlFor="gear-boot">{t.boot}</Label><Input id="gear-boot" inputMode="decimal" maxLength={4} placeholder="10.5" className="h-11" value={gear.boot_size} onChange={(e) => setGear({ ...gear, boot_size: e.target.value.replace(/[^0-9.]/g, "") })} /></div>
            </div>
            <div role="group" aria-label={t.ppe} className="space-y-2">
              <p className="text-sm font-medium">{t.ppe}</p>
              <div className="flex flex-wrap gap-2">
                {PPE_ITEMS.map((item) => { const on = gear.own_ppe.includes(item); return (
                  <button key={item} type="button" aria-pressed={on} onClick={() => setGear({ ...gear, own_ppe: on ? gear.own_ppe.filter((x) => x !== item) : [...gear.own_ppe, item] })}
                    className={cn("min-h-11 rounded-full border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary bg-primary text-black" : "border-input")}>
                    {t.ppeItems[item]}
                  </button>
                ); })}
              </div>
            </div>
            <ChipGroup label={t.ride} value={gear.needs_ride == null ? "" : gear.needs_ride ? "yes" : "no"} onChange={(v) => setGear({ ...gear, needs_ride: v === "" ? null : v === "yes" })}
              options={[{ value: "yes", label: t.yes }, { value: "no", label: t.no }]} />
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">{t.emergency}</legend>
              <div className="space-y-1"><Label htmlFor="gear-ec-name">{t.emergencyName}</Label><Input id="gear-ec-name" autoComplete="off" maxLength={120} className="h-11" value={gear.emergency_name} onChange={(e) => setGear({ ...gear, emergency_name: e.target.value })} /></div>
              <FormattedPhoneInput id="gear-ec-phone" label={t.emergencyPhone} value={gear.emergency_phone} onChange={(v) => setGear({ ...gear, emergency_phone: v })} />
            </fieldset>
            <Button size="lg" className="h-12 w-full text-base font-semibold text-black" disabled={save.isPending} onClick={() => { setSavedInfo(false); save.mutate(); }} data-testid="confirm-save">
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.save}
            </Button>
            {savedInfo && <p role="status" className="text-sm font-medium text-emerald-400" data-testid="confirm-saved">{t.saved}</p>}
            {save.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
          </CardContent></Card>
        </>
      )}

      {info.status !== "declined" && (declining ? (
        <Card><CardContent className="space-y-3 p-5">
          <h2 className="text-lg font-semibold">{t.cantTitle}</h2>
          <p className="text-sm text-muted-foreground">{t.cantHelp}</p>
          <div className="space-y-1"><Label htmlFor="cant-reason">{t.reason}</Label><Textarea id="cant-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <div className="flex flex-col gap-2">
            <Button variant="destructive" className="min-h-11" disabled={decline.isPending} onClick={() => decline.mutate()} data-testid="confirm-decline-send">{decline.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.cantSend}</Button>
            <Button variant="ghost" className="min-h-11" disabled={decline.isPending} onClick={() => setDeclining(false)}>{t.cancel}</Button>
          </div>
          {decline.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        </CardContent></Card>
      ) : (
        <button type="button" className="mx-auto block min-h-11 text-sm text-muted-foreground underline underline-offset-2" onClick={() => setDeclining(true)} data-testid="confirm-cant">{t.cant}</button>
      ))}
    </>,
  );
}
