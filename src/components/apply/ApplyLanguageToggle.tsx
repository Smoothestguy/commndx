import { cn } from "@/lib/utils";
import type { ApplyLang } from "@/lib/applyPage";
import { FLOW_TEXT } from "@/lib/applyFlow";

/** English / Español. The whole apply flow follows this one choice; it is remembered on the device. */
export function ApplyLanguageToggle({ lang, onChange }: { lang: ApplyLang; onChange: (l: ApplyLang) => void }) {
  return (
    <div role="radiogroup" aria-label={FLOW_TEXT[lang].language} className="inline-flex shrink-0 rounded-full border border-white/20 bg-black/40 p-0.5" data-testid="apply-language">
      {(["en", "es"] as const).map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={lang === l}
          lang={l}
          onClick={() => onChange(l)}
          className={cn("min-h-11 min-w-11 sm:min-h-9 sm:min-w-0 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", lang === l ? "bg-primary text-black" : "text-white")}
        >
          {/* Short labels on phones so the company name keeps its room. */}
          <span className="sm:hidden" aria-hidden>{l.toUpperCase()}</span>
          <span className="sr-only sm:not-sr-only">{l === "en" ? "English" : "Español"}</span>
        </button>
      ))}
    </div>
  );
}
