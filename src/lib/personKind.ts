import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// One derived type per person, worked out in the database from existing links (`personnel_kinds`): office staff
// (has a staff account), customer personnel (customer employer), agency personnel (a vendor with more than one
// person), otherwise our contract labor. Never stored and never relabeled by hand.
export type PersonKind = "contract" | "agency" | "customer" | "office";
export const KIND_LABEL: Record<PersonKind, string> = { contract: "Our contract labor", agency: "Agency personnel", customer: "Customer personnel", office: "Office staff" };
export type KindRow = { kind: PersonKind; employer: string | null };

/** Everyone's type and employer name, for office staff lists. One request, cached. */
export function usePersonKinds(enabled = true) {
  return useQuery({
    queryKey: ["personnel-kinds"], enabled, staleTime: 120_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("personnel_kinds");
      if (error) throw error;
      const out: Record<string, KindRow> = {};
      for (const r of (data ?? []) as { person_id: string; kind: PersonKind; employer: string | null }[]) out[r.person_id] = { kind: r.kind, employer: r.employer };
      return out;
    },
  });
}
/** "Employed by DOM SOLUTIONS" for agency and customer personnel; nothing for our own people. */
export const employedBy = (k?: KindRow | null) => (k && (k.kind === "agency" || k.kind === "customer") && k.employer ? `Employed by ${k.employer}` : null);
