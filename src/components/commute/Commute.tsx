import { Car } from "lucide-react";
import { Button } from "@/components/ui/button";
import { durationLabel, type WorkerTrip } from "../../../supabase/functions/_shared/commute";

// Commute logging as a worker sees it: one neutral permission question and their own commute times.
// Owner rule: nothing a worker can see mentions pay, compensation, distance thresholds or review.
export type Lang = "en" | "es";
export type MyTrip = WorkerTrip;
export const COMMUTE_TEXT = {
  en: {
    title: "Commute logging",
    question: "Allow commute logging? We record only when you leave and when you arrive, going and coming back. Nothing in between.",
    allow: "Allow", deny: "Don't allow", on: "Commute logging is on.", off: "Commute logging is off. We note times only, with no location.", change: "Change",
    trips: "Commute", none: "No commutes yet.", to: "To work", from: "Going home", open: "in progress", noEnd: "no arrival noted",
    problem: "Could not save. Please try again.",
    home: "Heading home", homeWhy: "Tap when you leave the site, then tap I'm home when you get there.",
    imHome: "I'm home", onWay: (t: string) => `Left the site ${t}. Tap when you get home.`, saving: "Saving…",
  },
  es: {
    title: "Registro de trayecto",
    question: "¿Permitir registrar su trayecto? Solo registramos cuando sale y cuando llega, de ida y de regreso. Nada más.",
    allow: "Permitir", deny: "No permitir", on: "El registro de trayecto está activado.", off: "El registro de trayecto está desactivado. Solo anotamos las horas, sin ubicación.", change: "Cambiar",
    trips: "Trayecto", none: "Aún no hay trayectos.", to: "Al trabajo", from: "A casa", open: "en curso", noEnd: "sin llegada anotada",
    problem: "No se pudo guardar. Inténtelo de nuevo.",
    home: "Voy a casa", homeWhy: "Toque al salir del sitio y luego toque Ya estoy en casa al llegar.",
    imHome: "Ya estoy en casa", onWay: (t: string) => `Salió del sitio ${t}. Toque cuando llegue a casa.`, saving: "Guardando…",
  },
} as const;

/** The one permission question (asked once per assignment on the arrival link page). */
export function CommuteQuestion({ lang, busy, error, onAnswer }: { lang: Lang; busy: boolean; error: boolean; onAnswer: (allow: boolean) => void }) {
  const t = COMMUTE_TEXT[lang];
  return (
    <div className="space-y-3" data-testid="commute-question">
      <p className="flex items-start gap-2 text-sm font-medium leading-snug"><Car aria-hidden className="mt-0.5 h-5 w-5 shrink-0" /><span>{t.question}</span></p>
      <div className="flex gap-2">
        <Button className="h-12 flex-1 text-base font-semibold" disabled={busy} onClick={() => onAnswer(true)} data-testid="commute-allow">{t.allow}</Button>
        <Button variant="outline" className="h-12 flex-1 text-base" disabled={busy} onClick={() => onAnswer(false)} data-testid="commute-deny">{t.deny}</Button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
    </div>
  );
}

/** The worker's own commute times: day, direction and how long. No status of any kind. */
export function CommuteTrips({ lang, trips }: { lang: Lang; trips: MyTrip[] }) {
  const t = COMMUTE_TEXT[lang];
  const day = (d: string) => new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  return (
    <div className="space-y-1.5" data-testid="my-commutes">
      <p className="text-sm font-medium">{t.trips}</p>
      {!trips.length ? <p className="text-sm text-muted-foreground">{t.none}</p> : <ul className="space-y-1">{trips.map((x) => (
        <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="min-w-0 break-words">{day(x.work_date)} · {x.direction === "to_work" ? t.to : t.from}{x.location?.name ? ` · ${x.location.name}` : ""}</span>
          <span className="text-muted-foreground">{x.minutes != null ? durationLabel(x.minutes) : x.open ? t.open : x.ended_at ? "" : t.noEnd}</span>
        </li>))}</ul>}
    </div>
  );
}
