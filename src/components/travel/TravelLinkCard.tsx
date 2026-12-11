import { useState } from "react";
import { Home, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { callAssignmentLink } from "@/lib/assignmentLink";
import { clockLabel } from "../../../supabase/functions/_shared/arrival";
import { TRAVEL_TEXT, TravelToggle, type Lang, type MyTrip } from "./TravelToggle";

// Travel pay on the worker's arrival link page: their own switch (offered only when the estimated one-way commute is
// over the threshold) and the return trip after clock-out. Two taps each way, one location point per tap.
export type LinkTravel = { offered: boolean; on: boolean; trips: MyTrip[]; can_return: boolean; open_return: MyTrip | null };
const readPosition = () => new Promise<GeolocationPosition | null>((resolve) => {
  if (!("geolocation" in navigator)) { resolve(null); return; }
  navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
});

export function TravelLinkCard({ token, lang, zone, travel, onTravel }: { token: string; lang: Lang; zone: string; travel: LinkTravel; onTravel: (t: LinkTravel) => void }) {
  const t = TRAVEL_TEXT[lang];
  const [busy, setBusy] = useState<"" | "opt" | "trip">("");
  const [error, setError] = useState(false);
  if (!travel.offered && !travel.on) return null;
  const run = async (kind: "opt" | "trip", body: Record<string, unknown>, withPoint = false) => {
    setBusy(kind); setError(false);
    try {
      const p = withPoint ? await readPosition() : null; // the phone asks for permission; a "no" still records the time
      const d: any = await callAssignmentLink({ ...body, token, ...(p ? { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } : {}) });
      if (d?.travel) onTravel(d.travel);
    } catch { setError(true); } finally { setBusy(""); }
  };
  return (
    <>
      {travel.on && (travel.open_return || travel.can_return) && <Card className="border-primary/50"><CardContent className="space-y-3 p-5" data-testid="return-card">
        {travel.open_return ? <>
          <p className="text-sm font-medium" data-testid="return-left">{t.onWay(clockLabel(travel.open_return.departed_at, zone))}</p>
          <Button size="lg" className="h-12 w-full text-base font-semibold" disabled={busy === "trip"} onClick={() => void run("trip", { action: "travel_home" }, true)} data-testid="im-home">
            {busy === "trip" ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t.reading}</> : <><Home aria-hidden className="mr-2 h-5 w-5" />{t.imHome}</>}
          </Button>
        </> : <>
          <Button size="lg" variant="outline" className="h-auto min-h-12 w-full whitespace-normal py-2 text-base font-semibold" disabled={busy === "trip"} onClick={() => void run("trip", { action: "travel_return_start" }, true)} data-testid="return-start">
            {busy === "trip" ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t.reading}</> : <><Home aria-hidden className="mr-2 h-5 w-5 shrink-0" />{t.home}</>}
          </Button>
          <p className="text-xs text-muted-foreground">{t.homeWhy}</p>
        </>}
      </CardContent></Card>}
      <Card><CardContent className="p-5"><TravelToggle lang={lang} on={travel.on} busy={busy === "opt"} error={error} trips={travel.trips} onChange={(on) => void run("opt", { action: "travel_opt", on })} /></CardContent></Card>
    </>
  );
}
