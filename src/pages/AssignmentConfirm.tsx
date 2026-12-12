import { WaitNotice, isWait } from "@/components/link/WaitNotice";
import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChipGroup } from "@/components/apply/ChipGroup";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { AssignmentDetailsCard } from "@/components/checkin/AssignmentDetailsCard";
import { usePublicLang } from "@/lib/publicLang";
import { LinkGate } from "@/components/link/LinkGate";
import { isLocked, readDevices, type LinkLock } from "@/lib/linkGate";
import { type ApplyLang } from "@/lib/applyPage";
import { fetchProfileGaps } from "@/lib/profileUpdateApi";
import { CompanyTextLink } from "@/components/contact/TextUs";
import { cn } from "@/lib/utils";
import { CantMakeIt, CheckinCards, type WorkerCheckin } from "@/components/checkin/WorkerCheckinCards";
import { onMyWayAllowed } from "../../supabase/functions/_shared/arrival";

// Public page behind the personal link in an assignment text. A link can be forwarded, so by itself it shows
// only the site, role and report time with "Continue as •••-1234"; the name, address, sizes, emergency contact
// and every action need the code sent to the worker's phone, entered once on this device.
type Shift = { key: "day" | "night"; start: string; end: string };
type Info = {
  ok: true; first_name: string; location: { name: string; address: string }; role: string | null; report: string | null; report_at?: string | null; zone?: string; shifts: Shift[];
  checkin?: Checkin | null;
  status: "sent" | "opened" | "confirmed" | "declined"; shift_choice: "day" | "night" | null; /** Staff (or an earlier pick) already set the shift: shown, not asked. */ shift_set?: boolean; needs_ride: boolean | null; info_saved: boolean;
  profile: { shirt_size: string | null; pants_waist: string | null; pants_length: string | null; boot_size: string | null; own_ppe: string[]; emergency_name: string; emergency_phone: string };
};

type Checkin = WorkerCheckin;

type Locked = LinkLock & { ok: true; location: { name: string; city?: string }; role: string | null; report: string | null; report_at?: string | null; zone?: string };

const TEXT = {
  en: {
    title: "Your assignment", lockedTitle: "Assignment", seoDescription: "Confirm your Fairfield Response Group assignment.", hi: (n: string) => `Hi ${n}, you're assigned to`, report: "Report", role: "Role", shift: "Shift", day: "Day", night: "Night", pickShift: "Which shift will you work?",
    confirm: "Confirm I received this", confirmed: "Confirmed — thank you", errShift: "Pick your shift first.",
    cant: "I can't make it", cantTitle: "Can't make it?", cantHelp: "Tell us so we can fill your spot. A reason helps but is optional.", reason: "Reason (optional)",
    cantSend: "Tell the office I can't make it", cancel: "Never mind", declined: "Thanks for telling us. The office has been notified that you can't make it.", declinedCall: "Changed your mind? Call",
    ciTitle: "Check in for your first day", ciBy: "Check in by", ciComing: "I'm coming", ciDone: "You're checked in. See you on site.",
    ciWarn: "If you don't check in by the deadline, you will be unassigned from the project.", ciOnboarding: "Finish your onboarding first. Use the onboarding link we sent you, then come back and check in.",
    omw: "On my way", omwAsk: "How long until you arrive?", omwMin: "min", omwSent: (m: number) => `Thanks. We told the site you're about ${m} minutes away.`,
    unTitle: "You were unassigned from the project", unBody: "We did not get your check-in before the deadline, so your spot was opened up.", unAsk: "Request to be put back", unAsked: "Request sent. A manager will review it and contact you.",
    expired: "This link is no longer active.", notFound: "We couldn't find this link.", problem: "Something went wrong. Please try again.", call: "Questions? Text us at", retry: "Try again",
  },
  es: {
    title: "Tu asignación", lockedTitle: "Asignación", seoDescription: "Confirma tu asignación con Fairfield Response Group.", hi: (n: string) => `Hola ${n}, estás asignado a`, report: "Preséntate", role: "Puesto", shift: "Turno", day: "Día", night: "Noche", pickShift: "¿Qué turno vas a trabajar?",
    confirm: "Confirmo que lo recibí", confirmed: "Confirmado — gracias", errShift: "Elige tu turno primero.",
    cant: "No puedo ir", cantTitle: "¿No puedes ir?", cantHelp: "Avísanos para cubrir tu lugar. El motivo ayuda, pero es opcional.", reason: "Motivo (opcional)",
    cantSend: "Avisar a la oficina que no puedo ir", cancel: "Mejor no", declined: "Gracias por avisar. La oficina ya sabe que no puedes ir.", declinedCall: "¿Cambiaste de opinión? Llama al",
    ciTitle: "Confirma tu primer día", ciBy: "Confirma antes de", ciComing: "Voy a ir", ciDone: "Asistencia confirmada. Nos vemos en el sitio.",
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
  const waiting = isWait(q.data) ? q.data : null;
  const locked = isLocked(q.data) ? q.data : null;
  const info = q.data && !isLocked(q.data) && !isWait(q.data) ? q.data : undefined;
  // Terms come first (owner Dec 12 2026): while they are not accepted, the details card leads and the check-in waits.
  const gapsQ = useQuery({ queryKey: ["profile-gaps", `confirm:${token}`], enabled: !!info, retry: false, staleTime: 60_000, queryFn: () => fetchProfileGaps({ confirm_token: token }) });
  const termsOpen = !!gapsQ.data?.gaps?.some((g) => g.gap === "terms");
  const holdCheckin = termsOpen || (!!info && gapsQ.isLoading);
  useEffect(() => {
    if (!info) return;
    setShift(info.shift_choice ?? "");
  }, [info]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["assignment-confirm", token] });
  const receive = useMutation({ mutationFn: () => call({ action: "receive", token, shift: shift || undefined }), onSuccess: refresh });
  const askBack = useMutation({ mutationFn: () => call({ action: "request_back", token }), onSuccess: refresh });

  const toggle = <ApplyLanguageToggle lang={lang} onChange={setLang} />;
  const phoneLink = <CompanyTextLink />;
  const shell = (children: React.ReactNode) => (
    <>
      <SEO title={t.title} description={t.seoDescription} noIndex />
      <main lang={lang} className="min-h-screen bg-background px-4 py-6">
        <AutoSpanish />
        <div className="mx-auto max-w-md space-y-4 sm:max-w-xl">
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
  // Opened too many times in an hour: a short notice, nothing else.
  if (waiting) return shell(<WaitNotice lang={lang} minutes={waiting.minutes} />);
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
  const canOnMyWay = onMyWayAllowed({ checkinStatus: ci?.status ?? null, startAt: ci?.start_at ?? null, reportAt: null, hasArrival: false, arrived: false }, Date.now()) === "ok";
  const confirmed = info.status === "confirmed";
  const shiftLabel = (s: Shift) => `${s.key === "day" ? t.day : t.night} ${mil(s.start)}–${mil(s.end)}`;
  const chosen = info.shifts.find((s) => s.key === (info.shift_choice ?? "day"));
  const askShift = info.shifts.length > 1 && !info.shift_set;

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
            {(!askShift || confirmed) && chosen && <><dt className="text-muted-foreground">{t.shift}</dt><dd className="font-medium" data-testid="confirm-shift">{shiftLabel(chosen)}</dd></>}
          </dl>
        </CardContent>
      </Card>

      {info.status !== "declined" && termsOpen && <AssignmentDetailsCard gate token={token} lang={lang} profile={info.profile} onSaved={() => { void refresh(); }} />}

      {info.status !== "declined" && !holdCheckin && <CheckinCards token={token} lang={lang} zone={info.zone} checkin={ci} canOnMyWay={canOnMyWay} etaAt={ci?.eta_at ?? null} onChange={() => { void refresh(); }} />}

      {info.status === "declined" ? (
        <Card><CardContent className="space-y-2 p-5" data-testid="confirm-declined">
          <p className="font-medium">{t.declined}</p>
          <p className="text-sm text-muted-foreground">{t.declinedCall} {phoneLink}</p>
        </CardContent></Card>
      ) : holdCheckin || ((ci?.status === "booked" || ci?.status === "kept") && !askShift) ? null : !confirmed ? (
        <Card><CardContent className="space-y-4 p-5">
          {askShift && (
            <div className={cn(shiftError && "rounded-lg border-2 border-destructive p-3")}>
              <ChipGroup label={t.pickShift} value={shift} onChange={(v) => { setShift(v as "day" | "night" | ""); setShiftError(false); }}
                options={info.shifts.map((s) => ({ value: s.key, label: shiftLabel(s) }))} />
              {shiftError && <p role="alert" className="mt-2 text-sm font-medium text-destructive">{t.errShift}</p>}
            </div>
          )}
          <Button size="lg" className="h-14 w-full text-lg font-semibold text-black" disabled={receive.isPending} data-testid="confirm-received"
            onClick={() => { if (askShift && !shift) { setShiftError(true); return; } receive.mutate(); }}>
            {receive.isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}{t.confirm}
          </Button>
          {receive.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        </CardContent></Card>
      ) : !ci || !["booked", "checked_in", "kept"].includes(ci.status) ? (
        <p className="flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 font-medium" data-testid="confirm-done">
          <CheckCircle2 aria-hidden className="h-5 w-5 text-emerald-400" />{t.confirmed}
        </p>
      ) : null}

      {/* One short form, only for what this worker's profile is still missing. Nothing missing = no card. */}
      {info.status !== "declined" && !termsOpen && <AssignmentDetailsCard token={token} lang={lang} profile={info.profile} onSaved={() => { void refresh(); }} />}

      {info.status !== "declined" && <CantMakeIt token={token} lang={lang} onDone={() => { void refresh(); }} />}
    </>,
  );
}
