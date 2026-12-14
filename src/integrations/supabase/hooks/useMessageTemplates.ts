import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type MessageTemplate = Database["public"]["Tables"]["message_templates"]["Row"];
export type MessageTemplateInsert = Database["public"]["Tables"]["message_templates"]["Insert"];
export type MessageTemplateUpdate = Database["public"]["Tables"]["message_templates"]["Update"];

export const MESSAGE_TEMPLATES_KEY = ["message-templates"] as const;
const TEMPLATES_STALE_MS = 30 * 60_000;
const activeOnly = (rows: MessageTemplate[]) => rows.filter((t) => t.is_active);

/** One shared list for every screen (kept 30 minutes; saving a template refreshes it). `enabled` lets a closed picker ask nothing. */
export function useMessageTemplates(includeInactive: boolean = false, enabled = true) {
  return useQuery({
    queryKey: MESSAGE_TEMPLATES_KEY,
    enabled,
    staleTime: TEMPLATES_STALE_MS,
    queryFn: async () => {
      const { data, error } = await supabase.from("message_templates").select("*").order("category").order("sort_order");
      if (error) throw error;
      return (data ?? []) as MessageTemplate[];
    },
    select: includeInactive ? undefined : activeOnly,
  });
}

export function useUpsertMessageTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: MessageTemplateInsert & { id?: string }) => {
      if (payload.id) {
        const { id, ...rest } = payload;
        const { data, error } = await supabase
          .from("message_templates")
          .update(rest as MessageTemplateUpdate)
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        return data;
      }
      const { data, error } = await supabase
        .from("message_templates")
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["message-templates"] }),
  });
}

export function useDeleteMessageTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("message_templates").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["message-templates"] }),
  });
}
