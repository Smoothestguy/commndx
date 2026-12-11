import { useState } from "react";
import { Home, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { callAssignmentLink } from "@/lib/assignmentLink";
import { clockLabel } from "../../../supabase/functions/_shared/arrival";
import { COMMUTE_TEXT, CommuteQuestion, CommuteTrips, type Lang, type MyTrip } from "./Commute";

// Commute logging on the worker's arrival link page: the one permission question (asked once per assignment), the
// trip home after clock-out (two taps) and their own commute times. Allowed = one location point per tap; not
// allowed = times only. No pay wording anywhere here.
export type LinkCommute = { ask: boolean; on: boolean; trips: MyTrip[]; can_return: boolean; open_return: MyTrip | null };
const readPosition = () => new Promise<GeolocationPosition | null>((resolve) => {
  if (!("geolocation" in navigator)) { resolve(null); return; }
  navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
});

export function CommuteLinkCard({ token, lang, zone, commute, onCommute }: { token: string; lang: Lang; zone: string; commute: LinkCommute; onCommute: (c: LinkCommute) => void }) {
  const t = COMMUTE_TEXT[lang];
  const [busy, setBusy] = useState<"" | "opt" | "trip">("");
  const [error, setError] = useState(false);
  const run = async (kind: "opt" | "trip", body: Record<string, unknown>) => {
    setBusy(kind); setError(false);
    try {
      const p = kind === "trip" && commute.on ? await readPosition() : null; // a point only when they allowed it
      const d: any = await callAssignmentLink({ ...body, token, ...(p ? { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } : {}) });
      if (d?.travel) onCommute(d.travel);
    } catch { setError(true); } finally { setBusy(""); }
  };
  const answer = (on: boolean) => void run("opt", { action: "travel_opt", on });
  return (
    <>
      {(commute.open_return || commute.can_return) && <Card className="border-primary/50"><CardContent className="space-y-3 p-5" data-testid="return-card">
        {commute.open_return ? <>
          <p className="text-sm font-medium" data-testid="return-left">{t.onWay(clockLabel(commute.open_return.departed_at, zone))}</p>
          <Button size="lg" className="h-12 w-full text-base font-semibold" disabled={busy === "trip"} onClick={() => void run("trip", { action: "travel_home" })} data-testid="im-home">
            {busy === "trip" ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t.saving}</> : <><Home aria-hidden className="mr-2 h-5 w-5" />{t.imHome}</>}
          </Button>
        </> : <>
          <Button size="lg" variant="outline" className="h-12 w-full text-base font-semibold" disabled={busy === "trip"} onClick={() => void run("trip", { action: "travel_return_start" })} data-testid="return-start">
            {busy === "trip" ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t.saving}</> : <><Home aria-hidden className="mr-2 h-5 w-5 shrink-0" />{t.home}</>}
          </Button>
          <p className="text-xs text-muted-foreground">{t.homeWhy}</p>
        </>}
        {error && busy === "" && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
      </CardContent></Card>}
      <Card><CardContent className="space-y-3 p-5" data-testid="commute-card">
        {commute.ask ? <CommuteQuestion lang={lang} busy={busy === "opt"} error={error} onAnswer={answer} /> : <>
          <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm" data-testid="commute-state">
            <span className="min-w-0">{commute.on ? t.on : t.off}</span>
            <Button variant="link" className="h-9 px-0 text-sm" disabled={busy === "opt"} onClick={() => answer(!commute.on)} data-testid="commute-change">{t.change}</Button>
          </p>
          {commute.trips.length > 0 && <div className="border-t pt-3"><CommuteTrips lang={lang} trips={commute.trips} /></div>}
        </>}
      </CardContent></Card>
    </>
  );
}
