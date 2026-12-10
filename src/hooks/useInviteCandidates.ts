import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type InviteFilters = {
  who: ("past_workers" | "applicants" | "bench")[];
  max_miles: number | null;
  skill: boolean;
  min_rating: number | null;
  availability: ("available" | "available_soon")[];
  worked_months: number | null;
  has_consent: boolean;
  profile_complete: boolean;
  q: string;
};
export const DEFAULT_INVITE_FILTERS: InviteFilters = {
  who: [], max_miles: null, skill: false, min_rating: null, availability: [], worked_months: null, has_consent: false, profile_complete: false, q: "",
};
export type InviteSort = "best" | "nearest" | "rated" | "recent";

export type InviteRow = {
  key: string; kind: "worker" | "applicant"; personnel_id: string | null; applicant_id: string | null; name: string; first_name: string | null;
  lang: string; on_bench: boolean; rating: number | null; miles: number | null; availability_status: string; available_from: string | null;
  last_project_name: string | null; last_worked_on: string | null; last_applied_on: string | null; match_reason: string | null; skill_match: boolean;
  can_text: boolean; profile_complete: boolean; phone_last4: string | null; invited_at: string | null;
};
export type InvitePage = {
  total: number; can_text: number; hidden: Record<string, number>; keys: string[]; no_consent_keys: string[]; rows: InviteRow[];
};
export type InvitePosition = { id: string; label: string; headcount: number; open: number; pay: number | null };
export type InviteMeta = {
  posting_id: string; is_open: boolean; task_order_id: string; title: string; project_name: string | null; start_at: string | null;
  location: string | null; has_coordinates: boolean; positions: InvitePosition[];
};

const rpc = (fn: string, args?: Record<string, unknown>) => (supabase as any).rpc(fn, args);
export const INVITE_PAGE_SIZE = 40;

export const useInviteOpenPostings = (enabled: boolean) =>
  useQuery({
    queryKey: ["invite-open-postings"], enabled, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await rpc("invite_open_postings");
      if (error) throw error;
      return (data ?? []) as { posting_id: string; title: string; project_name: string | null; start_at: string | null }[];
    },
  });

export const useInviteMeta = (postingId: string | null) =>
  useQuery({
    queryKey: ["invite-meta", postingId], enabled: !!postingId, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await rpc("invite_posting_meta", { p_posting_id: postingId });
      if (error) throw error;
      return (data ?? null) as InviteMeta | null;
    },
  });

/** Filtering, sorting and paging all happen in the database; the browser only ever holds the pages it shows. */
export function useInviteCandidates(args: { postingId: string | null; positionId: string | null; filters: InviteFilters; sort: InviteSort; onlyApplicantIds?: string[] | null }) {
  const { postingId, positionId, filters, sort, onlyApplicantIds } = args;
  return useInfiniteQuery({
    queryKey: ["invite-candidates", postingId, positionId, filters, sort, onlyApplicantIds?.length ?? 0, onlyApplicantIds?.[0] ?? null],
    enabled: !!postingId,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await rpc("invite_candidates", {
        p_posting_id: postingId, p_position_id: positionId, p_filters: { ...filters, q: filters.q.trim() }, p_sort: sort,
        p_limit: INVITE_PAGE_SIZE, p_offset: pageParam, p_only_applicant_ids: onlyApplicantIds?.length ? onlyApplicantIds : null,
      });
      if (error) throw error;
      return data as InvitePage;
    },
    getNextPageParam: (last, pages) => { const loaded = pages.reduce((n, p) => n + p.rows.length, 0); return loaded < last.total ? loaded : undefined; },
  });
}

export async function revealCandidatePhone(key: string): Promise<string> {
  const { data, error } = await rpc("invite_candidate_phone", { p_key: key });
  if (error) throw error;
  return String(data ?? "");
}

export type InviteSendResult = { key: string; name: string; status: "sent" | "failed" | "skipped"; language?: "en" | "es"; error?: string };
/** Sends in batches of 100 (the server limit); the server re-checks every person before texting. */
export async function sendCandidateInvites(body: { posting_id: string; position_id: string | null; keys: string[]; message_en: string; message_es?: string }) {
  const results: InviteSendResult[] = [];
  for (let i = 0; i < body.keys.length; i += 100) {
    const { data, error } = await supabase.functions.invoke("invite-candidates", { body: { action: "send", ...body, keys: body.keys.slice(i, i + 100) } });
    if (error) {
      let message = "Could not send the invites";
      try { const j = await (error as { context?: Response }).context?.json(); if (typeof j?.error === "string") message = j.error; } catch { /* keep default */ }
      if (!results.length) throw new Error(message);
      for (const key of body.keys.slice(i)) results.push({ key, name: "", status: "failed", error: message });
      break;
    }
    results.push(...((data?.results ?? []) as InviteSendResult[]));
  }
  return results;
}

/** Spanish version of the message through the existing translation service; merge fields must survive unchanged. */
export async function translateInvite(textWithTags: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("translate-form", { body: { content: { message: textWithTags }, targetLanguage: "Spanish" } });
  if (error) return null;
  const out = data?.translations?.message;
  return typeof out === "string" && out.trim() ? out.trim() : null;
}
