import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { signedDisplayUrl } from "@/lib/signedUrlBatch";
import {
  REVIEW_COLUMNS, REVIEW_COUNT_KEY, REVIEW_DOC_COLUMNS, REVIEW_LIST_KEY, REVIEW_W9_COLUMNS,
  type ReviewDoc, type ReviewW9, type ReviewWorker,
} from "@/lib/onboardingReview";

const STALE = 60_000;

/** Everyone waiting for review (any status; the page filters), in one request. */
export function useOnboardingReviewList(enabled = true) {
  return useQuery({
    queryKey: REVIEW_LIST_KEY, enabled, staleTime: STALE,
    queryFn: async (): Promise<ReviewWorker[]> => {
      const { data, error } = await supabase.from("personnel").select(REVIEW_COLUMNS)
        .eq("onboarding_status", "completed").is("i9_completed_at", null).is("deleted_at", null).is("merged_into_id", null)
        .order("onboarding_completed_at", { ascending: true, nullsFirst: false }).limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as ReviewWorker[];
    },
  });
}

/** Documents and W-9s for every worker in the queue: two requests for the whole list, never one per row. */
export function useOnboardingReviewExtras(ids: string[], enabled = true) {
  const key = [...ids].sort().join(",");
  return useQuery({
    queryKey: ["onboarding-review", "extras", key], enabled: enabled && ids.length > 0, staleTime: STALE,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const [docs, w9s] = await Promise.all([
        supabase.from("personnel_documents").select(REVIEW_DOC_COLUMNS).in("personnel_id", ids).order("uploaded_at", { ascending: true }),
        supabase.from("personnel_w9_forms").select(REVIEW_W9_COLUMNS).in("personnel_id", ids),
      ]);
      if (docs.error) throw docs.error;
      if (w9s.error) throw w9s.error;
      const byPerson: Record<string, { docs: ReviewDoc[]; w9s: ReviewW9[] }> = {};
      const slot = (id: string) => (byPerson[id] ??= { docs: [], w9s: [] });
      for (const d of (docs.data ?? []) as unknown as ReviewDoc[]) slot(d.personnel_id).docs.push(d);
      for (const w of (w9s.data ?? []) as unknown as ReviewW9[]) slot(w.personnel_id).w9s.push(w);
      return byPerson;
    },
  });
}

/** Menu badge: how many active workers are waiting. A count only, no rows; refreshed when a worker is saved. */
export function useOnboardingReviewCount(enabled = true) {
  return useQuery({
    queryKey: REVIEW_COUNT_KEY, enabled, staleTime: 5 * 60_000, refetchOnWindowFocus: false,
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase.from("personnel").select("id", { count: "exact", head: true })
        .eq("onboarding_status", "completed").is("i9_completed_at", null).is("deleted_at", null).is("merged_into_id", null).eq("status", "active");
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Display links for one worker's documents: all of them signed in one request and remembered for 55 minutes. */
export function useReviewDocLinks(workerId: string, docs: ReviewDoc[]) {
  return useQuery({
    queryKey: ["onboarding-review", "doc-links", workerId, docs.map((d) => d.id).join(",")], enabled: docs.length > 0, staleTime: 50 * 60_000, retry: 1,
    queryFn: async () => {
      const urls = await Promise.all(docs.map((d) => signedDisplayUrl("personnel-documents", d.file_path).catch(() => null)));
      return Object.fromEntries(docs.map((d, i) => [d.id, urls[i]])) as Record<string, string | null>;
    },
  });
}
