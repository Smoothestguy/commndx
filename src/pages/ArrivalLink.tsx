import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MapPin, Navigation, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { CompanyTextLink } from "@/components/contact/TextUs";
import { LinkGate } from "@/components/link/LinkGate";
import { SignatureCanvas, type SignatureCanvasHandle } from "@/components/documents/SignatureCanvas";
import { usePublicLang } from "@/lib/publicLang";
import { isLocked, readDevices, type LinkLock } from "@/lib/linkGate";
import { clockLabel } from "../../supabase/functions/_shared/arrival";

// Day-one arrival page behind the personal link in the assignment message. The link alone shows the site, city and
// report time. After the code on this phone: POC, a route button (the address is inside the map link, never printed),
// opt-in location for an ETA, and "I've arrived" with GPS and a signature. An arrival is not a clock-in.
type Arrival = { consent: "yes" | "no" | null; tracking_open: boolean; tracking_ends_at: string | null; can_arrive: "ok" | "too_early" | "too_late"; arrived_at: string | null; in_geofence: boolean | null; needs_review: boolean; eta_at: string | null; has_fence: boolean };
type Base = { ok: true; location: { name: string; city?: string }; report_at: string | null; zone: string };
type Info = Base & { first_name: string; role: string | null; poc: { name: string | null; phone: string | null } | null; route: { google: string; apple: string } | null; arrival: Arrival; checkin: { status: string; deadline_at: string } | null };
type Locked = Base & LinkLock;

const TEXT = {
  en: {
    title: "Day-one arrival", seo: "Your Fairfield Response Group day-one arrival link.", hi: (n: string) => `Hi ${n}, your first day is at`, report: "Report", role: "Role", poc: "Site contact",
    route: "Start route", noRoute: "Directions are not available yet. Text us for help.",
    shareWhy: "Share your location today so the crew lead knows your ETA.", shareNote: "Only today, only while this page is open, and it stops when you arrive. If you say no, the route button still works.",
    share: "Share my location", noThanks: "No thanks", sharing: "Sharing your location while this page stays open.", eta: "ETA", stop: "Stop sharing", notSharing: "You are not sharing your location.",
    blocked: "Location is blocked on this phone. The route button still works.", notToday: "Location sharing is only for your first day, until 2 hours after your report time.",
    arrive: "I've arrived", atSite: "You're at the site.", early: "You can confirm your arrival on your first day.", late: "This arrival link has closed. Tell your crew lead you are on site.",
    signTitle: "Confirm your arrival", sign: "Sign with your finger", clear: "Clear", confirm: "Confirm arrival", cancel: "Back",
    offSite: "You don't appear to be at the site. Tell us why, and the office will review it.", noGps: "We couldn't read your location. Tell us why, and the office will review it.", reason: "Reason", reading: "Reading your location…",
    arrived: (t: string) => `Arrived ${t} ✓`, arrivedNote: "This is not a clock-in. Clock in and out the usual way.", review: "The office will review this arrival.",
    checkin: "Confirm you're coming", expired: "This link is no longer active.", notFound: "We couldn't find this link.", problem: "Something went wrong. Please try again.", call: "Questions? Text us at", retry: "Try again",
  },
  es: {
    title: "Llegada del primer día", seo: "Tu enlace de llegada del primer día con Fairfield Response Group.", hi: (n: string) => `Hola ${n}, tu primer día es en`, report: "Preséntate", role: "Puesto", poc: "Contacto del sitio",
    route: "Iniciar ruta", noRoute: "Las indicaciones aún no están disponibles. Envíanos un mensaje.",
    shareWhy: "Comparte tu ubicación hoy para que el jefe de cuadrilla sepa a qué hora llegas.", shareNote: "Solo hoy, solo mientras esta página esté abierta, y se detiene cuando llegas. Si dices que no, el botón de ruta sigue funcionando.",
    share: "Compartir mi ubicación", noThanks: "No, gracias", sharing: "Compartiendo tu ubicación mientras esta página esté abierta.", eta: "Llegada estimada", stop: "Dejar de compartir", notSharing: "No estás compartiendo tu ubicación.",
    blocked: "La ubicación está bloqueada en este teléfono. El botón de ruta sigue funcionando.", notToday: "La ubicación solo se comparte en tu primer día, hasta 2 horas después de tu hora de presentación.",
    arrive: "Ya llegué", atSite: "Estás en el sitio.", early: "Podrás confirmar tu llegada en tu primer día.", late: "Este enlace de llegada ya cerró. Avisa a tu jefe de cuadrilla que estás en el sitio.",
    signTitle: "Confirma tu llegada", sign: "Firma con tu dedo", clear: "Borrar", confirm: "Confirmar llegada", cancel: "Atrás",
    offSite: "Parece que no estás en el sitio. Dinos por qué y la oficina lo revisará.", noGps: "No pudimos leer tu ubicación. Dinos por qué y la oficina lo revisará.", reason: "Motivo", reading: "Leyendo tu ubicación…",
    arrived: (t: string) => `Llegaste ${t} ✓`, arrivedNote: "Esto no es registrar tu entrada. Registra tu entrada y salida como siempre.", review: "La oficina revisará esta llegada.",
    checkin: "Confirma que vas a ir", expired: "Este enlace ya no está activo.", notFound: "No encontramos este enlace.", problem: "Algo salió mal. Inténtalo de nuevo.", call: "¿Preguntas? Envíanos un mensaje al", retry: "Intentar de nuevo",
  },
} as const;

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("assignment-confirm", { body: { ...body, devices: readDevices() } });
  if (error) {
    let payload: any = null;
    try { payload = await (error as any).context?.json?.(); } catch { /* keep default */ }
    throw Object.assign(new Error(payload?.error ?? "unavailable"), { payload });
  }
  return data;
}
function reportText(at: string | null, zone: string, lang: "en" | "es") {
  if (!at) return null;
  try {
    const d = new Date(at);
    const day = new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric" }).format(d);
    const p = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" }).formatToParts(d);
    const v = (k: string) => p.find((x) => x.type === k)?.value ?? "";
    return `${day} · ${v("hour")}${v("minute")} ${v("timeZoneName")}`;
  } catch { return null; }
}
const readPosition = () => new Promise<GeolocationPosition | null>((resolve) => {
  if (!("geolocation" in navigator)) { resolve(null); return; }
  navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
});
const SEND_EVERY_MS = 30_000;

export default function ArrivalLink() {
  const { token = "" } = useParams<{ token: string }>();
  const qc = useQueryClient();
  const { lang, setLang } = usePublicLang();
  const t = TEXT[lang];
  const key = ["arrival-link", token];
  const q = useQuery({ queryKey: key, enabled: token.length >= 20, retry: false, queryFn: () => call({ action: "arrival_get", token }) as Promise<Info | Locked> });
  const locked = isLocked(q.data) ? (q.data as Locked) : null;
  const info = q.data && !isLocked(q.data) ? (q.data as Info) : undefined;
  const setArrival = (a?: Arrival) => { if (a) qc.setQueryData(key, (old: any) => (old && !isLocked(old) ? { ...old, arrival: a } : old)); };

  const [inside, setInside] = useState<boolean | null>(null);
  const [gpsBlocked, setGpsBlocked] = useState(false);
  const consent = useMutation({ mutationFn: (allow: boolean) => call({ action: "arrival_consent", token, allow }), onSuccess: (d: any) => setArrival(d?.arrival) });
  const a = info?.arrival;
  const tracking = !!a && a.consent === "yes" && a.tracking_open && !a.arrived_at;
  const lastSent = useRef(0);
  // Location is read only after the person said yes, only while this page is open, and the watch ends with the page.
  useEffect(() => {
    if (!tracking || !("geolocation" in navigator)) return;
    let stopped = false;
    const id = navigator.geolocation.watchPosition((p) => {
      if (stopped || Date.now() - lastSent.current < SEND_EVERY_MS) return;
      lastSent.current = Date.now();
      call({ action: "arrival_position", token, lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy })
        .then((d: any) => { if (stopped) return; setInside(d?.in_geofence ?? null); setArrival(d?.arrival); })
        .catch((e: any) => { if (!stopped && e?.payload?.arrival) setArrival(e.payload.arrival); });
    }, (err) => { if (err.code === err.PERMISSION_DENIED) setGpsBlocked(true); }, { enableHighAccuracy: true, maximumAge: 15000 });
    return () => { stopped = true; navigator.geolocation.clearWatch(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracking, token]);

  // "I've arrived": one GPS reading, the reason when off site, and a signature.
  const [step, setStep] = useState<"idle" | "reading" | "sign">("idle");
  const [pos, setPos] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [needReason, setNeedReason] = useState<"" | "off" | "nogps">("");
  const [reason, setReason] = useState("");
  const [hasInk, setHasInk] = useState(false);
  const pad = useRef<SignatureCanvasHandle>(null);
  const begin = async () => {
    setStep("reading");
    const p = await readPosition();
    const here = p ? { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } : null;
    setPos(here);
    let why: "" | "off" | "nogps" = here ? "" : "nogps";
    if (here) { try { const d: any = await call({ action: "arrival_check", token, ...here }); if (d?.in_geofence === false) why = "off"; } catch { /* the server decides again on submit */ } }
    setNeedReason(why); setStep("sign");
  };
  const arrive = useMutation({
    mutationFn: () => call({ action: "arrived", token, ...(pos ?? {}), reason: reason.trim() || undefined, signature_png_base64: pad.current?.toDataURL() ?? "" }),
    onSuccess: (d: any) => { setArrival(d?.arrival); setStep("idle"); },
    onError: (e: any) => { if (e?.message === "reason_required") setNeedReason(e.payload?.has_gps ? "off" : "nogps"); },
  });

  const shell = (children: React.ReactNode) => (
    <>
      <SEO title={t.title} description={t.seo} noIndex />
      <main lang={lang} className="min-h-screen bg-background px-4 py-6">
        <AutoSpanish />
        <div className="mx-auto max-w-md space-y-4">
          <header className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">Fairfield Response Group</p><ApplyLanguageToggle lang={lang} onChange={setLang} /></header>
          {children}
          <p className="pb-4 text-center text-xs text-muted-foreground">{t.call} <CompanyTextLink /></p>
        </div>
      </main>
    </>
  );
  const head = (d: Base, hi?: string) => (
    <div className="space-y-1">
      <p className="text-sm text-muted-foreground">{hi ?? t.title}</p>
      <h1 className="break-words text-2xl font-bold leading-tight">{d.location.name}</h1>
      {d.location.city && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin aria-hidden className="h-4 w-4 shrink-0" />{d.location.city}</p>}
    </div>
  );

  if (q.isLoading) return shell(<div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>);
  if (locked) return shell(
    <Card><CardContent className="space-y-4 p-5" data-testid="arrival-locked">
      {head(locked)}
      {locked.report_at && <p className="text-sm"><span className="text-muted-foreground">{t.report}</span> <span className="font-medium">{reportText(locked.report_at, locked.zone, lang)}</span></p>}
      <LinkGate kind="confirm" token={token} lang={lang} lock={locked} onVerified={() => { void q.refetch(); }} />
    </CardContent></Card>,
  );
  if (q.error || !info || !a) {
    const code = (q.error as Error | null)?.message;
    return shell(<Card><CardContent className="space-y-3 p-5 text-center" data-testid="arrival-unavailable">
      <h1 className="text-lg font-semibold">{code === "expired" ? t.expired : code === "not_found" || token.length < 20 ? t.notFound : t.problem}</h1>
      {code !== "expired" && code !== "not_found" && token.length >= 20 && <Button variant="outline" onClick={() => q.refetch()}>{t.retry}</Button>}
    </CardContent></Card>);
  }

  const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const time = (iso: string) => clockLabel(iso, info.zone);
  return shell(
    <>
      <Card><CardContent className="space-y-4 p-5" data-testid="arrival-card">
        {head(info, t.hi(info.first_name))}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {info.report_at && <><dt className="text-muted-foreground">{t.report}</dt><dd className="font-medium" data-testid="arrival-report">{reportText(info.report_at, info.zone, lang)}</dd></>}
          {info.role && <><dt className="text-muted-foreground">{t.role}</dt><dd className="font-medium">{info.role}</dd></>}
          {info.poc && <><dt className="text-muted-foreground">{t.poc}</dt><dd className="font-medium break-words">{info.poc.name}{info.poc.phone && <a className="ml-2 inline-flex items-center gap-1 text-primary underline" href={`tel:${info.poc.phone.replace(/[^\d+]/g, "")}`}><Phone aria-hidden className="h-3.5 w-3.5" />{info.poc.phone}</a>}</dd></>}
        </dl>
        {info.route
          ? <Button asChild size="lg" className="h-12 w-full text-base font-semibold"><a href={apple ? info.route.apple : info.route.google} target="_blank" rel="noopener noreferrer" data-testid="start-route"><Navigation aria-hidden className="mr-2 h-5 w-5" />{t.route}</a></Button>
          : <p className="text-sm text-muted-foreground">{t.noRoute}</p>}
        {info.checkin && <Link to={`/confirm/${token}`} className="block text-center text-sm font-medium text-primary underline">{t.checkin}</Link>}
      </CardContent></Card>

      {a.arrived_at ? (
        <Card className="border-emerald-500/60"><CardContent className="space-y-1 p-5" data-testid="arrival-done">
          <p className="flex items-center gap-2 text-lg font-semibold"><CheckCircle2 aria-hidden className="h-5 w-5 text-emerald-500" />{t.arrived(time(a.arrived_at))}</p>
          {a.needs_review && <p className="text-sm text-muted-foreground">{t.review}</p>}
          <p className="text-sm text-muted-foreground">{t.arrivedNote}</p>
        </CardContent></Card>
      ) : (
        <>
          <Card><CardContent className="space-y-3 p-5" data-testid="share-card">
            {!a.tracking_open ? <p className="text-sm text-muted-foreground">{t.notToday}</p>
              : a.consent === "yes" ? <>
                  <p role="status" className="text-sm font-medium">{gpsBlocked ? t.blocked : t.sharing}{!gpsBlocked && a.eta_at && <span className="block text-base" data-testid="share-eta">{t.eta} {time(a.eta_at)}</span>}</p>
                  <Button variant="outline" className="h-11 w-full" disabled={consent.isPending} onClick={() => consent.mutate(false)}>{t.stop}</Button>
                </>
              : <>
                  <p className="text-sm font-medium">{a.consent === "no" ? t.notSharing : t.shareWhy}</p>
                  <p className="text-xs text-muted-foreground">{t.shareNote}</p>
                  <div className="flex gap-2">
                    <Button className="h-11 flex-1" disabled={consent.isPending} onClick={() => consent.mutate(true)}>{t.share}</Button>
                    {a.consent !== "no" && <Button variant="outline" className="h-11 flex-1" disabled={consent.isPending} onClick={() => consent.mutate(false)}>{t.noThanks}</Button>}
                  </div>
                </>}
          </CardContent></Card>

          <Card className={inside ? "border-primary" : undefined}><CardContent className="space-y-3 p-5" data-testid="arrive-card">
            {a.can_arrive === "too_early" ? <p className="text-sm text-muted-foreground">{t.early}</p>
              : a.can_arrive === "too_late" ? <p className="text-sm text-muted-foreground">{t.late}</p>
              : step === "sign" ? <>
                  <h2 className="text-lg font-semibold">{t.signTitle}</h2>
                  {needReason && <div className="space-y-1">
                    <p role="alert" className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm font-medium">{needReason === "off" ? t.offSite : t.noGps}</p>
                    <Textarea aria-label={t.reason} placeholder={t.reason} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
                  </div>}
                  <div>
                    <p className="mb-1 text-sm text-muted-foreground">{t.sign}</p>
                    <SignatureCanvas ref={pad} onInkChange={setHasInk} className="h-36 w-full rounded-md border bg-white" />
                    <Button variant="link" className="h-9 px-0 text-xs" onClick={() => pad.current?.clear()}>{t.clear}</Button>
                  </div>
                  {arrive.isError && (arrive.error as Error).message !== "reason_required" && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
                  <div className="flex gap-2">
                    <Button variant="outline" className="h-12 flex-1" disabled={arrive.isPending} onClick={() => setStep("idle")}>{t.cancel}</Button>
                    <Button className="h-12 flex-1 font-semibold" disabled={!hasInk || arrive.isPending || (!!needReason && reason.trim().length < 3)} onClick={() => arrive.mutate()} data-testid="confirm-arrival">{arrive.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.confirm}</Button>
                  </div>
                </>
              : <>
                  {inside && <p className="text-sm font-medium text-primary">{t.atSite}</p>}
                  <Button size="lg" variant={inside ? "default" : "outline"} className="h-12 w-full text-base font-semibold" disabled={step === "reading"} onClick={() => void begin()} data-testid="arrived-button">
                    {step === "reading" ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t.reading}</> : t.arrive}
                  </Button>
                </>}
          </CardContent></Card>
        </>
      )}
    </>,
  );
}
