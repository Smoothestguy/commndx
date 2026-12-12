import { useState } from "react";
import { Loader2, Minus, Navigation, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { callAssignmentLink } from "@/lib/assignmentLink";
import { LocationHelp } from "@/components/checkin/LocationHelp";
import { ETA_STEP_MIN, MAP_APPS, MAP_APP_LABEL, clockLabel, type MapApp } from "../../../supabase/functions/_shared/arrival";

// "Start route" on the arrival page = leaving now. It records the time and, if the person allows it, ONE location
// point, shows an estimated ETA they can move with - and +, then opens their map app with the destination inside
// the link (the address is never printed). Nothing is read after that until they press "I've arrived".
export type RouteArrival = { can_arrive: "ok" | "too_early" | "too_late"; arrived_at: string | null; departed_at: string | null; eta_at: string | null; eta_confirmed: boolean; late: boolean };
type Lang = "en" | "es";
const TEXT = {
  en: {
    route: "Start route", noRoute: "Directions are not available yet. Text us for help.",
    why: "Tap when you leave. We note the time so the crew lead knows your ETA. Nothing is tracked after that.",
    later: "On the day of your shift, this button also tells the site you have left.",
    pick: "Which map app do you use?", pickNote: "We'll remember it. You can change it any time.", change: "Change map app", leaving: "Noting that you left…",
    left: (t: string) => `Left ${t}`, eta: "ETA", noEta: "Set your arrival time", earlier: "5 minutes earlier", laterBtn: "5 minutes later",
    lateNote: "That is after your report time. The office will see you are running late.",
    confirmOpen: (app: string) => `Confirm and open ${app}`, open: (app: string) => `Open ${app}`, problem: "Something went wrong. Please try again.",
  },
  es: {
    route: "Iniciar ruta", noRoute: "Las indicaciones aún no están disponibles. Envíanos un mensaje.",
    why: "Toca al salir. Anotamos la hora para que el jefe de cuadrilla sepa a qué hora llegas. Después no se rastrea nada.",
    later: "El día de tu turno, este botón también avisa al sitio que ya saliste.",
    pick: "¿Qué aplicación de mapas usas?", pickNote: "La recordaremos. Puedes cambiarla cuando quieras.", change: "Cambiar aplicación de mapas", leaving: "Anotando que saliste…",
    left: (t: string) => `Saliste ${t}`, eta: "Llegada", noEta: "Pon tu hora de llegada", earlier: "5 minutos antes", laterBtn: "5 minutos después",
    lateNote: "Eso es después de tu hora de presentación. La oficina verá que vas tarde.",
    confirmOpen: (app: string) => `Confirmar y abrir ${app}`, open: (app: string) => `Abrir ${app}`, problem: "Algo salió mal. Inténtalo de nuevo.",
  },
} as const;

const readPosition = () => new Promise<GeolocationPosition | null>((resolve) => {
  if (!("geolocation" in navigator)) { resolve(null); return; }
  navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
});

export function StartRouteCard({ usePoint, requirePoint = false, token, lang, zone, reportAt, route, mapApp, arrival, onArrival }: {
  usePoint: boolean; /** Subcontractor/agency workers: Start route needs a GPS point. */ requirePoint?: boolean; token: string; lang: Lang; zone: string; reportAt: string | null; route: Record<MapApp, string> | null; mapApp: MapApp | null; arrival: RouteArrival; onArrival: (a: any) => void;
}) {
  const t = TEXT[lang];
  const deviceApp: MapApp = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? "apple" : "google";
  const [app, setApp] = useState<MapApp | null>(mapApp);
  const [choosing, setChoosing] = useState<false | "leave" | "change">(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [etaLocal, setEtaLocal] = useState<number | null>(null);
  if (!route) return <p className="text-sm text-muted-foreground">{t.noRoute}</p>;

  const leave = async () => {
    setBusy(true); setError(false);
    try {
      const p = usePoint || requirePoint ? await readPosition() : null; // one point only when they allowed it; otherwise the time alone
      if (requirePoint && !p) { setBlocked(true); return; } // required and the phone gave nothing: show how to turn it on
      setBlocked(false);
      const d: any = await callAssignmentLink({ action: "arrival_depart", token, ...(p ? { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } : {}) });
      onArrival(d?.arrival);
    } catch (e: any) { if (e?.message === "location_required") setBlocked(true); else setError(true); } finally { setBusy(false); }
  };
  const pick = async (next: MapApp) => {
    const then = choosing; setApp(next); setChoosing(false);
    callAssignmentLink({ action: "arrival_map_app", token, app: next }).catch(() => { /* asked again next time */ });
    if (then === "leave") await leave();
  };

  if (choosing) return (
    <div className="space-y-2" data-testid="map-app-picker">
      <p className="text-sm font-medium">{t.pick}</p>
      <div className="grid gap-2">{MAP_APPS.map((m) => <Button key={m} variant={m === app ? "default" : "outline"} className="h-12 text-base" onClick={() => void pick(m)}>{MAP_APP_LABEL[m]}</Button>)}</div>
      <p className="text-xs text-muted-foreground">{t.pickNote}</p>
    </div>
  );
  const changeApp = <button type="button" className="mx-auto block min-h-9 text-xs text-muted-foreground underline underline-offset-2" onClick={() => setChoosing("change")}>{t.change}</button>;
  const use = app ?? deviceApp;

  // Left already: the ETA with - and +, then the map app.
  if (arrival.departed_at && !arrival.arrived_at) {
    const base = arrival.eta_at ? Date.parse(arrival.eta_at) : null;
    const eta = etaLocal ?? base;
    const changed = etaLocal != null && etaLocal !== base;
    const late = eta != null && !!reportAt && eta > Date.parse(reportAt);
    const move = (min: number) => setEtaLocal(Math.max(Date.parse(arrival.departed_at!), (eta ?? Date.now() + 30 * 60_000) + min * 60_000));
    const confirm = () => {
      if (eta == null || (arrival.eta_confirmed && !changed)) return;
      callAssignmentLink({ action: "arrival_eta", token, eta_at: new Date(eta).toISOString() }).then((d: any) => { setEtaLocal(null); onArrival(d?.arrival); }).catch(() => setError(true));
    };
    return (
      <div className="space-y-3" data-testid="route-left">
        <p className="text-sm text-muted-foreground" data-testid="route-left-at">{t.left(clockLabel(arrival.departed_at, zone))}</p>
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label={t.earlier} onClick={() => move(-ETA_STEP_MIN)}><Minus className="h-5 w-5" /></Button>
          <p className={`min-w-0 text-center text-xl font-bold ${late ? "text-destructive" : ""}`} role="status" data-testid="route-eta">{eta != null ? `${t.eta} ${clockLabel(eta, zone)}` : t.noEta}</p>
          <Button variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label={t.laterBtn} onClick={() => move(ETA_STEP_MIN)}><Plus className="h-5 w-5" /></Button>
        </div>
        {late && <p role="alert" className="text-sm font-medium text-destructive">{t.lateNote}</p>}
        <Button asChild size="lg" className="h-12 w-full text-base font-semibold">
          <a href={route[use]} target="_blank" rel="noopener noreferrer" onClick={confirm} data-testid="open-map"><Navigation aria-hidden className="mr-2 h-5 w-5" />{arrival.eta_confirmed && !changed ? t.open(MAP_APP_LABEL[use]) : t.confirmOpen(MAP_APP_LABEL[use])}</a>
        </Button>
        {error && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        {changeApp}
      </div>
    );
  }
  // Not the day of the shift (or already arrived): directions only, nothing is recorded.
  if (arrival.can_arrive !== "ok" || arrival.arrived_at) return (
    <div className="space-y-2">
      <Button asChild size="lg" className="h-12 w-full text-base font-semibold"><a href={route[use]} target="_blank" rel="noopener noreferrer" data-testid="start-route"><Navigation aria-hidden className="mr-2 h-5 w-5" />{t.route}</a></Button>
      {arrival.can_arrive === "too_early" && <p className="text-xs text-muted-foreground">{t.later}</p>}
      {changeApp}
    </div>
  );
  return (
    <div className="space-y-2">
      <Button size="lg" className="h-12 w-full text-base font-semibold" disabled={busy} onClick={() => (app ? void leave() : setChoosing("leave"))} data-testid="start-route">
        {busy ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t.leaving}</> : <><Navigation aria-hidden className="mr-2 h-5 w-5" />{t.route}</>}
      </Button>
      <p className="text-xs text-muted-foreground">{t.why}</p>
      {blocked && <LocationHelp lang={lang} busy={busy} onRetry={() => void leave()} />}
      {error && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
      {app && changeApp}
    </div>
  );
}
