import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Car } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { COMMUTE_TEXT, CommuteTrips, type Lang, type MyTrip } from "./Commute";

// Worker profile → "Commute logging": the signed-in worker's own switch and commute times. The server finds their
// record from the sign-in, so this never reads or changes anyone else. No pay wording.
type Mine = { ok: true; worker: boolean; on: boolean; trips: MyTrip[] };
const call = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("commute-log", { body });
  if (error) throw error;
  return data as Mine;
};
export function MyCommuteCard({ lang }: { lang: Lang }) {
  const qc = useQueryClient();
  const t = COMMUTE_TEXT[lang];
  const key = ["my-commute"];
  const q = useQuery({ queryKey: key, queryFn: () => call({ action: "my" }), staleTime: 60_000 });
  const toggle = useMutation({ mutationFn: (on: boolean) => call({ action: "my_toggle", on }), onSuccess: (d) => qc.setQueryData(key, d) });
  const d = q.data;
  if (!d?.worker) return null;
  return <Card data-testid="my-commute"><CardContent className="space-y-3 p-5">
    <label className="flex min-h-11 items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-base font-semibold"><Car aria-hidden className="h-5 w-5 shrink-0" />{t.title}</span>
      <Switch checked={d.on} disabled={toggle.isPending} onCheckedChange={(on) => toggle.mutate(on)} aria-label={t.title} className="shrink-0" data-testid="commute-switch" />
    </label>
    <p className="text-sm text-muted-foreground">{t.question}</p>
    {toggle.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
    {d.trips.length > 0 && <div className="border-t pt-3"><CommuteTrips lang={lang} trips={d.trips} /></div>}
  </CardContent></Card>;
}
