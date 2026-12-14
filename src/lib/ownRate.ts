import { supabase } from "@/integrations/supabase/client";
import { sharedRequest } from "@/lib/sharedRequest";

/** The signed-in person's own hourly rate, asked once per ten minutes however many parts of the screen show session earnings. */
export const ownHourlyRate = (userId: string) =>
  sharedRequest(`own-rate:${userId}`, 10 * 60_000, () =>
    supabase.from("personnel").select("hourly_rate").eq("user_id", userId).maybeSingle());
