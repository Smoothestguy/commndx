import { useEffect, useState } from "react";
import { LifeBuoy, X } from "lucide-react";
import { HelpChat, type HelpMsg } from "./HelpChat";
import { askApplicant, HELP_TEXT, helpStatus } from "@/lib/assistant";

/** Apply-page help: general answers only. It has no access to applications and keeps the chat only on this screen. */
export function ApplyHelp({ lang, raised = false }: { lang: "en" | "es"; raised?: boolean }) {
  const t = HELP_TEXT[lang];
  const [open, setOpen] = useState(false), [messages, setMessages] = useState<HelpMsg[]>([]);
  const [on, setOn] = useState(false);
  useEffect(() => { let live = true; void helpStatus().then((r) => { if (live) setOn(r.applicant); }); return () => { live = false; }; }, []);
  if (!on) return null;
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} data-testid="apply-help-open" style={{ marginBottom: "env(safe-area-inset-bottom)" }}
      className={`fixed right-4 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-lg ${raised ? "bottom-24 sm:bottom-4" : "bottom-4"}`}>
      <LifeBuoy className="h-5 w-5" />{t.open}
    </button>
  );
  return (
    <div role="dialog" aria-label={t.applyTitle} data-testid="apply-help"
      className="dark fixed inset-x-2 bottom-2 z-50 flex max-h-[75dvh] min-h-[340px] flex-col gap-3 rounded-2xl border border-border bg-background p-4 text-foreground shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[380px]" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-base font-semibold"><LifeBuoy className="h-5 w-5" />{t.applyTitle}</p>
        <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-accent"><X className="h-5 w-5" /></button>
      </div>
      <HelpChat lang={lang} intro={t.applyIntro} examples={t.examplesApply} messages={messages} onMessages={setMessages}
        ask={(_q, all) => askApplicant(all.map((m) => ({ role: m.role, content: m.content })), lang)} />
    </div>
  );
}
