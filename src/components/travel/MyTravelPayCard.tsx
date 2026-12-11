import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { TravelToggle, type Lang, type MyTrip } from "./TravelToggle";

// Worker profile: the signed-in worker's own travel pay switch and trips. The server finds their record from the
// sign-in, so this never reads or changes anyone else. Hidden when travel pay does not apply to them.
type Mine = { ok: true; offered: boolean; on: boolean; trips: MyTrip[] };
const call = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("travel-pay", { body });
  if (error) throw error;
  return data as Mine;
};
export function MyTravelPayCard({ lang }: { lang: Lang }) {
  const qc = useQueryClient();
  const key = ["my-travel-pay"];
  const q = useQuery({ queryKey: key, queryFn: () => call({ action: "my" }), staleTime: 60_000 });
  const toggle = useMutation({ mutationFn: (on: boolean) => call({ action: "my_toggle", on }), onSuccess: (d) => qc.setQueryData(key, d) });
  const d = q.data;
  if (!d || (!d.offered && !d.on && !d.trips.length)) return null;
  return <Card data-testid="my-travel-pay"><CardContent className="p-5"><TravelToggle lang={lang} on={d.on} busy={toggle.isPending} error={toggle.isError} trips={d.trips} onChange={(on) => toggle.mutate(on)} /></CardContent></Card>;
}
