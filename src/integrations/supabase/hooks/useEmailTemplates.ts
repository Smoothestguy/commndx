import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { EmailContent, EmailKey, Lang } from "@/lib/emailTemplates";

export type EmailTemplateRow = Database["public"]["Tables"]["email_templates"]["Row"];
const KEY = ["email-templates"];

/** The owner's saved wording; an email with no row uses the built-in wording. */
export function useEmailTemplates() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("email_templates").select("*");
      if (error) throw error;
      return (data ?? []) as EmailTemplateRow[];
    },
  });
}

export function useSaveEmailTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, en, es }: { key: EmailKey; en: EmailContent; es: EmailContent }) => {
      const { error } = await supabase.from("email_templates").upsert({
        template_key: key,
        subject_en: en.subject.trim(), preheader_en: en.preheader.trim(), body_en: en.body,
        subject_es: es.subject.trim(), preheader_es: es.preheader.trim(), body_es: es.body,
      }, { onConflict: "template_key" });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/** Restore default: removes the saved wording so the built-in wording is used again. */
export function useRestoreEmailTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (key: EmailKey) => {
      const { error } = await supabase.from("email_templates").delete().eq("template_key", key);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/** The test always goes to the signed-in admin's own address; the server accepts no recipient. */
export function useSendTestEmail() {
  return useMutation({
    mutationFn: async ({ key, lang, draft }: { key: EmailKey; lang: Lang; draft: EmailContent }) => {
      const { data, error } = await supabase.functions.invoke("email-template-test", { body: { action: "send", key, lang, draft } });
      if (error) {
        let message = "The test could not be sent";
        try { const b = await (error as { context?: Response }).context?.json(); if (typeof b?.error === "string") message = b.error; } catch { /* keep the plain message */ }
        throw new Error(message);
      }
      return data as { sent: boolean; to: string; id: string | null; subject: string };
    },
  });
}

export function useTestEmailInfo(enabled: boolean) {
  return useQuery({
    queryKey: ["email-template-test-info"], enabled, staleTime: 3600_000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("email-template-test", { body: { action: "info" } });
      if (error) throw error;
      return data as { to: string; text_number: string };
    },
  });
}
