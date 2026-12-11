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
  location: string | null; project_city?: string | null; project_state?: string | null; has_coordinates: boolean; own_coordinates?: boolean; positions: InvitePosition[];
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
type InviteMessageBody = { posting_id: string; position_id: string | null; message_en: string; message_es?: string };
const fnError = async (error: unknown, fallback: string) => {
  try { const j = await (error as { context?: Response }).context?.json(); if (typeof j?.error === "string") return j.error; } catch { /* keep default */ }
  return fallback;
};
/**
 * Sends in chunks of 50 that all carry the batch id of this one Send click. The server refuses a second text to the
 * same person for the same batch id, so a double tap or a retry of a chunk can never text anyone twice.
 */
export async function sendCandidateInvites(body: InviteMessageBody & { keys: string[]; batch_id: string }) {
  const results: InviteSendResult[] = [];
  for (let i = 0; i < body.keys.length; i += 50) {
    const { data, error } = await supabase.functions.invoke("invite-candidates", { body: { action: "send", ...body, keys: body.keys.slice(i, i + 50) } });
    if (error) {
      const message = await fnError(error, "Could not send the invites");
      if (!results.length) throw new Error(message);
      for (const key of body.keys.slice(i)) results.push({ key, name: "", status: "failed", error: message });
      break;
    }
    results.push(...((data?.results ?? []) as InviteSendResult[]));
  }
  return results;
}

export type InvitePreviewSample = { name: string; language: "en" | "es"; text: string; chars: number; segments: number; unicode: boolean };
export type InvitePreview = {
  count: number; en: number; es: number; over_one: number; max_segments: number; total_segments: number;
  sample: InvitePreviewSample | null; sample_en: InvitePreviewSample | null; sample_es: InvitePreviewSample | null; longest: InvitePreviewSample | null;
};
/**
 * The texts exactly as the sender would write them (same server code, each person's own name, position, language
 * and distance), with a stand-in link of the real length. Nothing is sent and no link is created.
 */
export function useInvitePreview(args: InviteMessageBody & { keys: string[]; sample_key: string | null; enabled: boolean }) {
  const { enabled, ...body } = args;
  return useQuery({
    queryKey: ["invite-preview", body.posting_id, body.position_id, body.message_en, body.message_es ?? "", body.sample_key, body.keys.length, body.keys[0] ?? null, body.keys[body.keys.length - 1] ?? null],
    enabled: enabled && !!body.posting_id && body.message_en.trim().length > 0,
    placeholderData: keepPreviousData, staleTime: 30_000, retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("invite-candidates", { body: { action: "preview", ...body, keys: body.keys.slice(0, 1000) } });
      if (error) throw new Error(await fnError(error, "Could not load the preview"));
      return data as InvitePreview;
    },
  });
}

/** Spanish version of the message through the existing translation service; merge fields must survive unchanged. */
export async function translateInvite(textWithTags: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("translate-form", { body: { content: { message: textWithTags }, targetLanguage: "Spanish" } });
  if (error) return null;
  const out = data?.translations?.message;
  return typeof out === "string" && out.trim() ? out.trim() : null;
}
