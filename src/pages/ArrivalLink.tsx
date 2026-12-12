import { WaitNotice, isWait } from "@/components/link/WaitNotice";
import { useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MapPin, Phone } from "lucide-react";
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
import { isLocked, type LinkLock } from "@/lib/linkGate";
import { callAssignmentLink as call, siteStamp } from "@/lib/assignmentLink";
import { CHECKIN_TEXT, CantMakeIt, CheckinCards, type WorkerCheckin } from "@/components/checkin/WorkerCheckinCards";
import { clockLabel, type MapApp } from "../../supabase/functions/_shared/arrival";
import { StartRouteCard, type RouteArrival } from "@/components/checkin/StartRouteCard";
import { CommuteLinkCard, type LinkCommute } from "@/components/commute/CommuteLinkCard";
import { BiometricPhotoStep } from "@/components/apply/BiometricPhotoStep";
import { LocationHelp } from "@/components/checkin/LocationHelp";
import { FORM_TEXT, locationQuestion } from "@/lib/agencyWorkerForm";

// Arrival page behind the personal link in the assignment message. The link alone shows the site, city and report
// time. After the code on this phone: POC, "Start route" (leaving now: the time, one optional location point, an ETA
// they can adjust, then their map app; the address is inside the map link, never printed), the first-day check-in
// buttons, and "I've arrived" with one location reading and a signature. Nothing is tracked in between.
// An arrival is not a clock-in.
type Arrival = RouteArrival & { in_geofence: boolean | null; needs_review: boolean; has_fence: boolean };
type Base = { ok: true; location: { name: string; city?: string }; report_at: string | null; zone: string };
type Info = Base & { first_name: string; role: string | null; poc: { name: string | null; phone: string | null } | null; route: Record<MapApp, string> | null; map_app: MapApp | null; arrival: Arrival; checkin: WorkerCheckin | null; travel?: LinkCommute; punch_path?: string | null;
  /** Subcontractor/agency workers: location check-in is required (Allow, then a GPS point on Start route and I've arrived). */ location_checkin?: { required: boolean; allowed: boolean };
  /** Subcontractor/agency worker with a photo on file but no face-photo consent: asked here; never blocks the trip. */ face_consent_needed?: boolean };
type Locked = Base & LinkLock;

const TEXT = {
  en: {
    title: "Your arrival", seo: "Your Fairfield Response Group arrival link.", hi: (n: string) => `Hi ${n}, your shift is at`, report: "Report", role: "Role", poc: "Site contact",
    arrive: "I've arrived", arriveHint: "Confirms you're at the site", early: "You can confirm your arrival on the day of your shift.", late: "This arrival link has closed. Tell your crew lead you are on site.",
    signTitle: "Confirm your arrival", sign: "Sign with your finger", clear: "Clear", confirm: "Confirm arrival", cancel: "Back",
    offSite: "You don't appear to be at the site. Tell us why, and the office will review it.", noGps: "We couldn't read your location. Tell us why, and the office will review it.", reason: "Reason", reading: "Reading your location…",
    arrived: (t: string) => `Arrived ${t} ✓`, arrivedNote: "This is not a clock-in. Clock in and out the usual way.", clockIn: "Clock in now?", review: "The office will review this arrival.",
    expired: "This link is no longer active.", notFound: "We couldn't find this link.", problem: "Something went wrong. Please try again.", call: "Questions? Text us at", retry: "Try again",
  },
  es: {
    title: "Tu llegada", seo: "Tu enlace de llegada con Fairfield Response Group.", hi: (n: string) => `Hola ${n}, tu turno es en`, report: "Preséntate", role: "Puesto", poc: "Contacto del sitio",
    arrive: "Ya llegué", arriveHint: "Confirma que está en el sitio", early: "Podrás confirmar tu llegada el día de tu turno.", late: "Este enlace de llegada ya cerró. Avisa a tu jefe de cuadrilla que estás en el sitio.",
    signTitle: "Confirma tu llegada", sign: "Firma con tu dedo", clear: "Borrar", confirm: "Confirmar llegada", cancel: "Atrás",
    offSite: "Parece que no estás en el sitio. Dinos por qué y la oficina lo revisará.", noGps: "No pudimos leer tu ubicación. Dinos por qué y la oficina lo revisará.", reason: "Motivo", reading: "Leyendo tu ubicación…",
    arrived: (t: string) => `Llegaste ${t} ✓`, arrivedNote: "Esto no es registrar tu entrada. Registra tu entrada y salida como siempre.", clockIn: "¿Registrar tu entrada ahora?", review: "La oficina revisará esta llegada.",
    expired: "Este enlace ya no está activo.", notFound: "No encontramos este enlace.", problem: "Algo salió mal. Inténtalo de nuevo.", call: "¿Preguntas? Envíanos un mensaje al", retry: "Intentar de nuevo",
  },
} as const;

const reportText = (at: string | null, zone: string, lang: "en" | "es") => siteStamp(at, zone, lang);
const readPosition = () => new Promise<GeolocationPosition | null>((resolve) => {
  if (!("geolocation" in navigator)) { resolve(null); return; }
  navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
});

export default function ArrivalLink() {
  const { token = "" } = useParams<{ token: string }>();
  const qc = useQueryClient();
  const { lang, setLang } = usePublicLang();
  const t = TEXT[lang];
  const key = ["arrival-link", token];
  const q = useQuery({ queryKey: key, enabled: token.length >= 20, retry: false, queryFn: () => call({ action: "arrival_get", token }) as Promise<Info | Locked> });
  const waiting = isWait(q.data) ? q.data : null;
  const locked = isLocked(q.data) ? (q.data as Locked) : null;
  const info = q.data && !isLocked(q.data) && !isWait(q.data) ? (q.data as Info) : undefined;
  const setArrival = (a?: Arrival) => { if (a) qc.setQueryData(key, (old: any) => (old && !isLocked(old) ? { ...old, arrival: a } : old)); };
  const setTravel = (tr?: LinkCommute) => { if (tr) qc.setQueryData(key, (old: any) => (old && !isLocked(old) ? { ...old, travel: tr } : old)); };

  const a = info?.arrival;
  const [declined, setDeclined] = useState(false);
  const mustLocate = !!info?.location_checkin?.required;
  const mustAnswer = mustLocate && !info?.location_checkin?.allowed;
  const [blocked, setBlocked] = useState(false);
  const allow = useMutation({
    mutationFn: () => call({ action: "arrival_allow_location", token }),
    onSuccess: (d: any) => { if (d?.location_checkin) qc.setQueryData(key, (old: any) => (old && !isLocked(old) ? { ...old, location_checkin: d.location_checkin } : old)); },
  });

  const [faceOk, setFaceOk] = useState(false);
  const face = useMutation({
    mutationFn: () => call({ action: "arrival_face_consent", token }),
    onSuccess: (d: any) => qc.setQueryData(key, (old: any) => (old && !isLocked(old) ? { ...old, face_consent_needed: !!d?.face_consent_needed } : old)),
  });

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
    if (mustLocate && !here) { setBlocked(true); setStep("idle"); return; } // required: no "no location" path, show how to turn it on
    setBlocked(false);
    let why: "" | "off" | "nogps" = here ? "" : "nogps";
    if (here) { try { const d: any = await call({ action: "arrival_check", token, ...here }); if (d?.in_geofence === false) why = "off"; } catch { /* the server decides again on submit */ } }
    setNeedReason(why); setStep("sign");
  };
  const arrive = useMutation({
    mutationFn: () => call({ action: "arrived", token, ...(pos ?? {}), reason: reason.trim() || undefined, signature_png_base64: pad.current?.toDataURL() ?? "" }),
    onSuccess: (d: any) => { setArrival(d?.arrival); setTravel(d?.travel); setStep("idle"); },
    onError: (e: any) => { if (e?.message === "reason_required") setNeedReason(e.payload?.has_gps ? "off" : "nogps"); if (e?.message === "location_required") { setBlocked(true); setStep("idle"); } },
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
  if (waiting) return shell(<WaitNotice lang={lang} minutes={waiting.minutes} />);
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
        {!declined && mustAnswer && <div className="space-y-2" data-testid="location-question">
          <p className="font-medium">{locationQuestion(lang)}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{FORM_TEXT[lang].locHelp}</p>
          <Button size="lg" className="h-12 w-full text-base font-semibold" disabled={allow.isPending} onClick={() => allow.mutate()} data-testid="location-allow">{allow.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{FORM_TEXT[lang].allow}</Button>
          {allow.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        </div>}
        {!declined && !mustAnswer && <StartRouteCard requirePoint={mustLocate} usePoint={!!info.travel?.on} token={token} lang={lang} zone={info.zone} reportAt={info.report_at} route={info.route} mapApp={info.map_app} arrival={a} onArrival={setArrival} />}
      </CardContent></Card>

      {!declined && info.face_consent_needed && (
        <Card><CardContent className="space-y-3 p-5" data-testid="face-consent-card">
          <BiometricPhotoStep lang={lang} consent={faceOk} onConsent={setFaceOk} value={null} onChange={() => {}} required={false} consentOnly note={FORM_TEXT[lang].photoConsentNote} />
          <Button size="lg" className="h-12 w-full text-base font-semibold" disabled={!faceOk || face.isPending} onClick={() => face.mutate()} data-testid="face-consent-agree">{face.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{FORM_TEXT[lang].faceAgree}</Button>
          {face.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        </CardContent></Card>
      )}

      {declined ? (
        <Card><CardContent className="space-y-2 p-5" data-testid="arrival-declined">
          <p className="font-medium">{CHECKIN_TEXT[lang].declined}</p>
          <p className="text-sm text-muted-foreground">{CHECKIN_TEXT[lang].declinedCall} <CompanyTextLink /></p>
        </CardContent></Card>
      ) : a.arrived_at ? (
        <Card className="border-emerald-500/60"><CardContent className="space-y-1 p-5" data-testid="arrival-done">
          <p className="flex items-center gap-2 text-lg font-semibold"><CheckCircle2 aria-hidden className="h-5 w-5 text-emerald-500" />{t.arrived(time(a.arrived_at))}</p>
          {a.needs_review && <p className="text-sm text-muted-foreground">{t.review}</p>}
          <p className="text-sm text-muted-foreground">{t.arrivedNote}</p>
          {/* Arriving does not clock anyone in; this only opens their own usual clock-in page. */}
          {info.punch_path && <Button asChild variant="outline" className="mt-2 h-12 w-full text-base font-semibold"><a href={info.punch_path} data-testid="clock-in-now">{t.clockIn}</a></Button>}
        </CardContent></Card>
      ) : (
        <>
          <CheckinCards token={token} lang={lang} zone={info.zone} checkin={info.checkin} canOnMyWay={false} etaAt={null} onChange={() => { void q.refetch(); }} />

          <Card><CardContent className="space-y-3 p-5" data-testid="arrive-card">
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
                  {arrive.isError && !["reason_required", "location_required"].includes((arrive.error as Error).message) && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
                  <div className="flex gap-2">
                    <Button variant="outline" className="h-12 flex-1" disabled={arrive.isPending} onClick={() => setStep("idle")}>{t.cancel}</Button>
                    <Button className="h-12 flex-1 font-semibold" disabled={!hasInk || arrive.isPending || (!!needReason && reason.trim().length < 3)} onClick={() => arrive.mutate()} data-testid="confirm-arrival">{arrive.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t.confirm}</Button>
                  </div>
                </>
              : <>
                  <Button size="lg" className="h-12 w-full text-base font-semibold" disabled={step === "reading" || mustAnswer} onClick={() => void begin()} data-testid="arrived-button">
                    {step === "reading" ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t.reading}</> : t.arrive}
                  </Button>
                  <p className="text-center text-sm text-muted-foreground" data-testid="arrive-hint">{t.arriveHint}</p>
                  {blocked && <LocationHelp lang={lang} busy={step === "reading"} onRetry={() => void begin()} />}
                </>}
          </CardContent></Card>
          <CantMakeIt token={token} lang={lang} onDone={() => setDeclined(true)} />
        </>
      )}
      {!declined && info.travel && <CommuteLinkCard token={token} lang={lang} zone={info.zone} commute={info.travel} onCommute={setTravel} />}
    </>,
  );
}
