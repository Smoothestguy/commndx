import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { callAssignmentLink, siteStamp } from "@/lib/assignmentLink";
import { cn } from "@/lib/utils";
import { clockLabel, etaMinutesFromClock } from "../../../supabase/functions/_shared/arrival";

// The worker's first-day buttons: "I'm coming", "On my way" (they type when they expect to arrive) and "Can't make it".
// One copy, used by the assignment page (/confirm) and the day-one arrival page (/arrive). Nothing here reads location.
export type WorkerCheckin = { status: "booked" | "checked_in" | "cant_make_it" | "unassigned_no_checkin" | "kept" | "not_required"; deadline: string; deadline_at: string; start_at: string;
  needs_ride: boolean | null; needs_lodging: boolean | null; on_my_way_at: string | null; eta_minutes: number | null; eta_at?: string | null; back_requested: boolean; needs_onboarding: boolean };
type Lang = "en" | "es";

export const CHECKIN_TEXT = {
  en: {
    ciTitle: "Check in for your first day", ciBy: "Check in by", ciComing: "I'm coming", ciDone: "You're checked in. See you on site.", ciRide: "I need a ride", ciLodging: "I need lodging", ciBack: "You're back on this site. Tap below to confirm you're coming.",
    ciWarn: "If you don't check in by the deadline, you will be unassigned from the project.", ciOnboarding: "Finish your onboarding first. Use the onboarding link we sent you, then come back and check in.",
    omw: "On my way", omwAsk: "What time will you arrive?", omwTime: "Arrival time", omwSend: "Tell the site", omwQuick: "Or pick how long:", omwMin: "min", omwBad: "Enter a time within the next 10 hours.",
    omwSent: (time: string) => `Thanks. We told the site you'll arrive about ${time}.`, omwChange: "Change time",
    cant: "I can't make it", cantTitle: "Can't make it?", cantHelp: "Tell us so we can fill your spot. A reason helps but is optional.", reason: "Reason (optional)",
    cantSend: "Tell the office I can't make it", cancel: "Never mind", declined: "Thanks for telling us. The office has been notified that you can't make it.", declinedCall: "Changed your mind? Call",
    problem: "Something went wrong. Please try again.",
  },
  es: {
    ciTitle: "Confirma tu primer día", ciBy: "Confirma antes de", ciComing: "Voy a ir", ciDone: "Asistencia confirmada. Nos vemos en el sitio.", ciRide: "Necesito transporte", ciLodging: "Necesito hospedaje", ciBack: "Regresaste a este sitio. Toca abajo para confirmar que vas a ir.",
    ciWarn: "Si no confirmas antes de la hora límite, quedarás sin asignar del proyecto.", ciOnboarding: "Primero termina tu registro. Usa el enlace de registro que te enviamos y luego vuelve a confirmar.",
    omw: "Voy en camino", omwAsk: "¿A qué hora vas a llegar?", omwTime: "Hora de llegada", omwSend: "Avisar al sitio", omwQuick: "O elige cuánto falta:", omwMin: "min", omwBad: "Escribe una hora dentro de las próximas 10 horas.",
    omwSent: (time: string) => `Gracias. Avisamos al sitio que llegas como a las ${time}.`, omwChange: "Cambiar hora",
    cant: "No puedo ir", cantTitle: "¿No puedes ir?", cantHelp: "Avísanos para cubrir tu lugar. El motivo ayuda, pero es opcional.", reason: "Motivo (opcional)",
    cantSend: "Avisar a la oficina que no puedo ir", cancel: "Mejor no", declined: "Gracias por avisar. La oficina ya sabe que no puedes ir.", declinedCall: "¿Cambiaste de opinión? Llama al",
    problem: "Algo salió mal. Inténtalo de nuevo.",
  },
} as const;

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return "America/Chicago"; } };

export function CheckinCards({ token, lang, zone, checkin: ci, canOnMyWay, etaAt, onChange }: {
  token: string; lang: Lang; zone?: string | null; checkin: WorkerCheckin | null; canOnMyWay: boolean; etaAt: string | null; onChange: () => void;
}) {
  const t = CHECKIN_TEXT[lang], z = zone || deviceZone();
  const [needs, setNeeds] = useState({ ride: false, lodging: false });
  const [clock, setClock] = useState("");
  const [bad, setBad] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sentAt, setSentAt] = useState<string | null>(null);
  const checkIn = useMutation({ mutationFn: () => callAssignmentLink({ action: "checkin", token, needs_ride: needs.ride, needs_lodging: needs.lodging }), onSuccess: onChange });
  const onMyWay = useMutation({
    mutationFn: (eta: number) => callAssignmentLink({ action: "on_my_way", token, eta_minutes: eta }),
    onSuccess: (d: any) => { setSentAt(d?.eta_at ?? null); setEditing(false); setClock(""); onChange(); },
  });
  const eta = sentAt ?? etaAt;
  const sendClock = () => { const m = etaMinutesFromClock(clock, z, Date.now()); if (m == null) { setBad(true); return; } setBad(false); onMyWay.mutate(m); };
  return <>
    {/* "kept" = staff approved them back onto the roster: the same one button, with no deadline. */}
    {(ci?.status === "booked" || ci?.status === "kept") && (
      <Card className="border-primary"><CardContent className="space-y-4 p-5" data-testid="checkin-card">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{t.ciTitle}</h2>
          {ci.status === "kept" ? <p className="text-sm text-muted-foreground" data-testid="checkin-back">{t.ciBack}</p>
            : <p className="flex items-center gap-1.5 text-sm"><Clock aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="text-muted-foreground">{t.ciBy}</span> <span className="font-semibold" data-testid="checkin-deadline">{siteStamp(ci.deadline_at, zone, lang) ?? ci.deadline}</span></p>}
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
        {ci.status === "booked" && <p className="text-xs text-muted-foreground">{t.ciWarn}</p>}
        {checkIn.isError && <p role="alert" className="text-sm font-medium text-destructive">{(checkIn.error as Error)?.message === "onboarding_required" ? t.ciOnboarding : t.problem}</p>}
      </CardContent></Card>
    )}
    {ci?.status === "checked_in" && (
      <p className="flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 font-medium" data-testid="checkin-done"><CheckCircle2 aria-hidden className="h-5 w-5 text-emerald-400" />{t.ciDone}</p>
    )}
    {canOnMyWay && (
      <Card><CardContent className="space-y-3 p-5" data-testid="checkin-omw">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Navigation aria-hidden className="h-5 w-5" />{t.omw}</h2>
        {eta && !editing
          ? <>
              <p role="status" className="text-sm font-medium" data-testid="omw-sent">{t.omwSent(clockLabel(eta, z))}</p>
              <Button variant="link" className="h-9 px-0 text-sm" onClick={() => setEditing(true)}>{t.omwChange}</Button>
            </>
          : <>
              <p className="text-sm text-muted-foreground">{t.omwAsk}</p>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <Label htmlFor="omw-time">{t.omwTime}</Label>
                  <input id="omw-time" type="time" value={clock} onChange={(e) => { setClock(e.target.value); setBad(false); }} aria-invalid={bad}
                    className="h-12 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                </div>
                <Button className="h-12 font-semibold text-black" disabled={!clock || onMyWay.isPending} onClick={sendClock} data-testid="omw-send">{onMyWay.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.omwSend}</Button>
              </div>
              {bad && <p role="alert" className="text-sm font-medium text-destructive">{t.omwBad}</p>}
              <p className="text-xs text-muted-foreground">{t.omwQuick}</p>
              <div className="grid grid-cols-4 gap-2">{[15, 30, 45, 60].map((m) => <Button key={m} variant="outline" className="min-h-12" disabled={onMyWay.isPending} onClick={() => onMyWay.mutate(m)}>{m} {t.omwMin}</Button>)}</div>
            </>}
        {onMyWay.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
      </CardContent></Card>
    )}
  </>;
}

export function CantMakeIt({ token, lang, onDone }: { token: string; lang: Lang; onDone: () => void }) {
  const t = CHECKIN_TEXT[lang];
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const decline = useMutation({ mutationFn: () => callAssignmentLink({ action: "decline", token, reason: reason.trim() || undefined }), onSuccess: () => { setOpen(false); onDone(); } });
  if (!open) return <button type="button" className="mx-auto block min-h-11 text-sm text-muted-foreground underline underline-offset-2" onClick={() => setOpen(true)} data-testid="confirm-cant">{t.cant}</button>;
  return (
    <Card><CardContent className="space-y-3 p-5">
      <h2 className="text-lg font-semibold">{t.cantTitle}</h2>
      <p className="text-sm text-muted-foreground">{t.cantHelp}</p>
      <div className="space-y-1"><Label htmlFor="cant-reason">{t.reason}</Label><Textarea id="cant-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      <div className="flex flex-col gap-2">
        <Button variant="destructive" className="min-h-11" disabled={decline.isPending} onClick={() => decline.mutate()} data-testid="confirm-decline-send">{decline.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.cantSend}</Button>
        <Button variant="ghost" className="min-h-11" disabled={decline.isPending} onClick={() => setOpen(false)}>{t.cancel}</Button>
      </div>
      {decline.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
    </CardContent></Card>
  );
}
