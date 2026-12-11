import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { onboardingStage, type OnboardingLink, type OnboardingStage } from "@/lib/applicationTabs";

/**
 * Onboarding stage per applicant that has a worker record (for the Approved tab).
 * Reads only stage fields; the onboarding link itself is never selected.
 * The key sits under "personnel-applicant-ids" so every hire/approval refresh also refreshes this.
 */
export const useOnboardingProgress = (enabled = true) =>
  useQuery({
    queryKey: ["personnel-applicant-ids", "onboarding"],
    enabled,
    queryFn: async () => {
      const workers: { id: string; applicant_id: string | null; onboarding_status: string | null; onboarding_completed_at: string | null }[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from("personnel").select("id, applicant_id, onboarding_status, onboarding_completed_at")
          .not("applicant_id", "is", null).order("id").range(offset, offset + 999);
        if (error) throw error;
        workers.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      const open = workers.filter((w) => !w.onboarding_completed_at && w.onboarding_status !== "completed").map((w) => w.id);
      const links = new Map<string, OnboardingLink[]>();
      for (let i = 0; i < open.length; i += 100) {
        const { data, error } = await supabase.from("personnel_onboarding_tokens").select("personnel_id, first_opened_at, used_at, revoked_at").in("personnel_id", open.slice(i, i + 100));
        if (error) throw error;
        for (const t of data ?? []) links.set(t.personnel_id, [...(links.get(t.personnel_id) ?? []), t]);
      }
      const byApplicant = new Map<string, OnboardingStage>();
      for (const w of workers) {
        if (!w.applicant_id) continue;
        const stage = onboardingStage(w, links.get(w.id) ?? []);
        // Two worker records for one applicant: a finished one wins.
        if (byApplicant.get(w.applicant_id) !== "complete") byApplicant.set(w.applicant_id, stage);
      }
      return byApplicant;
    },
  });
