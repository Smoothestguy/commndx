import { Car } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { hoursLabel } from "@/lib/travelPay";

// The worker's own travel pay switch and trip list, shared by the arrival link page and the worker profile.
// Off by default; shown only when their estimated one-way commute is over the threshold for a site they are on.
export type Lang = "en" | "es";
export type MyTrip = { id: string; work_date: string; direction: "to_work" | "from_work"; departed_at: string; ended_at: string | null; minutes: number | null; status: "open" | "pending" | "approved" | "rejected"; approved_minutes: number | null; auto_closed: boolean; location?: { name: string } | null };
export const TRAVEL_TEXT = {
  en: {
    title: "Travel pay", toggle: "Track my commute for travel pay (only if you live more than 1 hour from the site)",
    points: ["Your location is recorded only when you tap Leaving and Arrived, in each direction.", "Never in between, never in the background.", "You can turn it off any time. Trips already recorded stay so they can be paid."],
    note: "Travel time is reviewed by the office before it counts. It is separate from your clocked hours.",
    trips: "My trips", none: "No trips yet.", to: "To work", from: "Going home", status: { open: "In progress", pending: "Pending review", approved: "Approved", rejected: "Not approved" },
    noEnd: "no end recorded", problem: "Could not save. Please try again.",
    home: "Heading home? Track return travel", homeWhy: "Tap when you leave the site, then tap I'm home when you get there. One location point each time.",
    imHome: "I'm home", onWay: (t: string) => `Left the site ${t}. Tap when you get home.`, reading: "Reading your location…",
  },
  es: {
    title: "Pago de viaje", toggle: "Registrar mi trayecto para pago de viaje (solo si vives a más de 1 hora del sitio)",
    points: ["Tu ubicación se registra solo cuando tocas Salgo y Llegué, en cada dirección.", "Nunca en el camino, nunca en segundo plano.", "Puedes apagarlo cuando quieras. Los viajes ya registrados se conservan para pagarlos."],
    note: "La oficina revisa el tiempo de viaje antes de que cuente. Es aparte de tus horas registradas.",
    trips: "Mis viajes", none: "Aún no hay viajes.", to: "Al trabajo", from: "A casa", status: { open: "En curso", pending: "Pendiente de revisión", approved: "Aprobado", rejected: "No aprobado" },
    noEnd: "sin final registrado", problem: "No se pudo guardar. Inténtalo de nuevo.",
    home: "¿Vas a casa? Registra el viaje de regreso", homeWhy: "Toca al salir del sitio y luego toca Ya estoy en casa al llegar. Un punto de ubicación cada vez.",
    imHome: "Ya estoy en casa", onWay: (t: string) => `Saliste del sitio ${t}. Toca cuando llegues a casa.`, reading: "Leyendo tu ubicación…",
  },
} as const;

export function TravelToggle({ lang, on, busy, error, onChange, trips }: { lang: Lang; on: boolean; busy: boolean; error: boolean; onChange: (on: boolean) => void; trips: MyTrip[] }) {
  const t = TRAVEL_TEXT[lang];
  const day = (d: string) => new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  return (
    <div className="space-y-3" data-testid="travel-toggle">
      <p className="flex items-center gap-2 text-base font-semibold"><Car aria-hidden className="h-5 w-5 shrink-0" />{t.title}</p>
      <label className="flex min-h-11 items-start gap-3">
        <Switch checked={on} disabled={busy} onCheckedChange={onChange} aria-label={t.toggle} className="mt-0.5 shrink-0" data-testid="travel-switch" />
        <span className="min-w-0 text-sm font-medium leading-snug">{t.toggle}</span>
      </label>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{t.points.map((p) => <li key={p}>{p}</li>)}</ul>
      <p className="text-xs text-muted-foreground">{t.note}</p>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
      {(on || trips.length > 0) && <div className="space-y-1.5 border-t pt-3" data-testid="my-trips">
        <p className="text-sm font-medium">{t.trips}</p>
        {!trips.length ? <p className="text-sm text-muted-foreground">{t.none}</p> : <ul className="space-y-1">{trips.map((x) => (
          <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="min-w-0 break-words">{day(x.work_date)} · {x.direction === "to_work" ? t.to : t.from}{x.location?.name ? ` · ${x.location.name}` : ""}</span>
            <span className="text-muted-foreground">{x.status === "approved" ? hoursLabel(x.approved_minutes) : x.minutes != null ? hoursLabel(x.minutes) : x.status === "open" ? "" : t.noEnd}{" "}
              <span className={x.status === "approved" ? "font-medium text-emerald-600" : x.status === "rejected" ? "text-destructive" : "font-medium text-foreground"}>{t.status[x.status]}</span></span>
          </li>))}</ul>}
      </div>}
    </div>
  );
}
