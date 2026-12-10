import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PolishedDescription } from "@/lib/applyPage";

interface Props {
  /** The description exactly as staff typed it. It is never changed here. */
  text: string;
  value: PolishedDescription | null;
  onChange: (next: PolishedDescription | null) => void;
}

const lines = (s: string) => s.split("\n").map((l) => l.replace(/^[\s•\-*]+/, "").trim()).filter(Boolean);

/**
 * Proposes a cleaned-up English + Spanish version of the description for the public page.
 * Staff review and edit the proposal; nothing is used until they accept it, and the typed text stays as it is.
 */
export function PolishDescription({ text, value, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ source: string; enB: string; enR: string; esB: string; esR: string } | null>(null);
  const stale = !!value && value.source.trim() !== text.trim();

  const open = (p: PolishedDescription) =>
    setDraft({ source: p.source, enB: p.en.bullets.join("\n"), enR: p.en.requirements.join("\n"), esB: p.es.bullets.join("\n"), esR: p.es.requirements.join("\n") });

  const polish = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("polish-job-description", { body: { text: text.trim() } });
      if (error || !data?.en) {
        let message = data?.error as string | undefined;
        if (!message && error && "context" in error) message = (await (error as any).context?.json?.().catch(() => null))?.error;
        throw new Error(typeof message === "string" ? message : "The suggestion could not be created. Try again.");
      }
      open(data as PolishedDescription);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The suggestion could not be created. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const accept = () => {
    if (!draft) return;
    const next: PolishedDescription = {
      source: draft.source,
      en: { bullets: lines(draft.enB), requirements: lines(draft.enR) },
      es: { bullets: lines(draft.esB), requirements: lines(draft.esR) },
    };
    if (!next.en.bullets.length || !next.es.bullets.length) { toast.error("Keep at least one line in English and in Spanish."); return; }
    onChange(next);
    setDraft(null);
    toast.success("Polished version will show on the public page once you save.");
  };

  return (
    <div className="mt-2 space-y-2" data-testid="polish-description">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={polish} disabled={busy || text.trim().length < 10}>
          {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
          {value ? "Polish again" : "Polish description"}
        </Button>
        {value && !draft && (
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => open(value)}>Edit polished version</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Remove</Button>
          </>
        )}
        <span className="text-xs text-muted-foreground">
          {value
            ? stale
              ? "You changed the text after polishing — the public page shows your original text until you polish again."
              : "A polished English + Spanish version is used on the public page. Your text above is unchanged."
            : "Suggests a clean English + Spanish version for the public page. You review it first; your text is never changed."}
        </span>
      </div>
      {draft && (
        <div className="rounded-md border p-3 space-y-3 bg-muted/20">
          <p className="text-sm font-medium">Suggested version — edit anything, one line per bullet</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="text-xs">The job (English)</Label><Textarea rows={4} value={draft.enB} onChange={(e) => setDraft({ ...draft, enB: e.target.value })} /></div>
            <div><Label className="text-xs">El trabajo (Español)</Label><Textarea rows={4} value={draft.esB} onChange={(e) => setDraft({ ...draft, esB: e.target.value })} /></div>
            <div><Label className="text-xs">Requirements (English)</Label><Textarea rows={3} value={draft.enR} onChange={(e) => setDraft({ ...draft, enR: e.target.value })} /></div>
            <div><Label className="text-xs">Requisitos (Español)</Label><Textarea rows={3} value={draft.esR} onChange={(e) => setDraft({ ...draft, esR: e.target.value })} /></div>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={accept}>Use this version</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>Discard</Button>
          </div>
        </div>
      )}
    </div>
  );
}
