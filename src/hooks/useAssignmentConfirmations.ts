import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { confirmStatus, type ConfirmStatus } from "../../supabase/functions/_shared/assignmentConfirm";

export type AssignmentConfirmation = {
  id: string; personnel_id: string; location_assignment_id: string; status: ConfirmStatus;
  sent_at: string; report_at: string | null; opened_at: string | null; received_at: string | null; declined_at: string | null;
  decline_reason: string | null; shift_choice: "day" | "night" | null; needs_ride: boolean | null; send_count: number;
};

export const CONFIRM_LABEL: Record<ConfirmStatus, string> = { sent: "Sent", opened: "Opened", confirmed: "Confirmed", declined: "Can't make it" };

/** Confirmation-link status per person for one location (one row per assignment; staff read-only). */
export function useAssignmentConfirmations(locationId: string | undefined) {
  return useQuery({
    queryKey: ["assignment-confirmations", locationId],
    enabled: !!locationId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.from("assignment_confirmations" as any) as any)
        .select("id, personnel_id, location_assignment_id, sent_at, report_at, opened_at, received_at, declined_at, decline_reason, shift_choice, needs_ride, send_count")
        .eq("location_id", locationId);
      if (error) throw error;
      const byPerson: Record<string, AssignmentConfirmation> = {};
      for (const r of (data ?? []) as Omit<AssignmentConfirmation, "status">[]) byPerson[r.personnel_id] = { ...r, status: confirmStatus(r) };
      return byPerson;
    },
  });
}
