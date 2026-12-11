import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { CardSite } from "@/lib/siteLabel";

/** Under the phone list's key root, so any saved decision refreshes the chips with the cards. */
export const CARD_EXTRAS_KEY = ["applications-phone", "extras"] as const;

export interface CardExtras { personnel_id: string | null; sites: CardSite[] }

/** Site assignments for every application on the visible page, in one read (never one per card). */
export function useApplicationCardExtras(applicationIds: string[]) {
  const ids = [...applicationIds].sort();
  return useQuery({
    queryKey: [...CARD_EXTRAS_KEY, ids],
    enabled: ids.length > 0,
    staleTime: 30000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("application_card_extras", { p_ids: ids });
      if (error) throw error;
      const out: Record<string, CardExtras> = {};
      for (const row of (data ?? []) as { application_id: string; personnel_id: string | null; sites: CardSite[] | null }[]) out[row.application_id] = { personnel_id: row.personnel_id, sites: row.sites ?? [] };
      return out;
    },
  });
}

/**
 * Small photos for every application on the visible page, in one request. The links last an hour, so they are kept
 * for 45 minutes and are not refreshed by list changes (a new link would make the phone download each photo again).
 */
export function useApplicantThumbs(applicationIds: string[]) {
  const ids = [...applicationIds].sort();
  return useQuery({
    queryKey: ["applicant-thumbs", ids],
    enabled: ids.length > 0,
    staleTime: 45 * 60_000,
    gcTime: 50 * 60_000,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("applicant-thumbs", { body: { application_ids: ids } });
      if (error) throw error;
      return ((data as { photos?: Record<string, string> } | null)?.photos ?? {}) as Record<string, string>;
    },
  });
}
