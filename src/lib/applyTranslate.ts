// Spanish for staff-written job text. The page's own words are translated in applyFlow.ts / applyPage.ts; what
// staff typed for one job (title, position names, description, requirements, custom questions) comes from the
// server, which translates each sentence once and stores it. Anything not translated yet stays in English.
import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { polishedFor, splitJobText, type ApplyLang, type ApplyPosition, type ApplyTaskOrder } from "@/lib/applyPage";

const clean = (list: (string | null | undefined)[]) => [...new Set(list.map((s) => String(s ?? "").trim()).filter((s) => s.length > 1 && s.length <= 400 && /[A-Za-z]{2}/.test(s)))];

/** The staff-written job text that has no stored Spanish version yet (the accepted polished Spanish is used as is). */
export function jobTextsForSpanish(to: ApplyTaskOrder, positions: ApplyPosition[], fallbackDescription?: string | null): string[] {
  const texts: (string | null | undefined)[] = [to.title, to.approx_duration, ...positions.map((p) => p.position_label)];
  if (!polishedFor(to, "es")) {
    const { bullets, requirements } = splitJobText(to.work_summary);
    texts.push(...bullets, ...requirements);
    if (!bullets.length && fallbackDescription) texts.push(...fallbackDescription.split(/\n+/));
  }
  return clean(texts);
}

/** `tx(text)` returns the stored Spanish for a staff-written string, or the string itself. English never calls the server. */
export function usePublicTranslations(postingToken: string | undefined, lang: ApplyLang, texts: string[]) {
  const list = useMemo(() => clean(texts).slice(0, 80), [texts]);
  const key = list.join("\u0001");
  const q = useQuery({
    queryKey: ["apply-translate", postingToken, key],
    enabled: lang === "es" && !!postingToken && list.length > 0,
    staleTime: Infinity, gcTime: Infinity, retry: 1,
    // While a longer list loads (the form's questions arrive after the job), keep showing what is already Spanish.
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("apply-translate", { body: { posting_token: postingToken, texts: list } });
      if (error) throw error;
      return (data?.translations ?? {}) as Record<string, string>;
    },
  });
  const map = lang === "es" ? q.data : undefined;
  const tx = useCallback((text: string | null | undefined): string => {
    const s = String(text ?? "");
    return map?.[s.trim()] ?? s;
  }, [map]);
  return { tx, pending: lang === "es" && q.isLoading };
}
