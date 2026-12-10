import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Gap } from "@/lib/profileGaps";

type EntityType = "applicant" | "personnel";

/** One person's missing profile items, from the database rule `profile_gaps` (staff, or a worker's own). */
export function useProfileGaps(type: EntityType, id: string | null | undefined) {
  return useQuery({
    queryKey: ["staff-profile-gaps", type, id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("profile_gaps", { p_entity_type: type, p_entity_id: id });
      if (error) throw error;
      return (data ?? []) as Gap[];
    },
  });
}

/** Missing items for a whole list in one call (lists must not ask per row). */
export function useProfileGapsBatch(type: EntityType, ids: string[]) {
  const key = ids.length ? `${ids.length}:${ids[0]}:${ids[ids.length - 1]}` : "none";
  return useQuery({
    queryKey: ["staff-profile-gaps-batch", type, key],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const map = new Map<string, Gap[]>();
      for (let i = 0; i < ids.length; i += 500) {
        const { data, error } = await (supabase as any).rpc("profile_gaps_batch", { p_entity_type: type, p_ids: ids.slice(i, i + 500) });
        if (error) throw error;
        for (const row of (data ?? []) as { entity_id: string; gaps: Gap[] }[]) map.set(row.entity_id, row.gaps ?? []);
      }
      return map;
    },
  });
}
