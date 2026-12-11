import type { ReactNode } from "react";
import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { LangSwitcher, usePublicLang } from "@/lib/publicLang";

/**
 * Wraps a worker-facing screen whose English is written in the code: shows the EN / ES switch, sets the page
 * language, and shows the stored Spanish (src/lib/i18n/es.json) while Spanish is selected.
 */
export function WorkerLanguage({ children, switcher = true }: { children: ReactNode; switcher?: boolean }) {
  usePublicLang();
  return (
    <>
      {switcher && <LangSwitcher />}
      <AutoSpanish />
      {children}
    </>
  );
}
