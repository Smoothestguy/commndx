import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Loader2, MailX } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LangSwitcher, usePublicLang } from "@/lib/publicLang";
import { CompanyTextLink } from "@/components/contact/TextUs";

// Public page behind the unsubscribe link in job-opening emails. The signed link is the proof; the page shows
// only a masked address. It turns off job-opening emails only.
const TEXT = {
  en: {
    title: "Job emails", ask: (e: string) => `Stop job-opening emails to ${e}?`, keep: "You will still get emails about your own application, onboarding and shifts.",
    stop: "Unsubscribe", done: (e: string) => `Done. We won't send job-opening emails to ${e}.`, undo: "Turn job emails back on",
    back: (e: string) => `Job-opening emails to ${e} are back on.`, bad: "This link is not valid. Open the link from your most recent email.",
    problem: "Something went wrong. Please try again.", retry: "Try again", questions: "Questions? Text us at",
  },
  es: {
    title: "Correos de vacantes", ask: (e: string) => `¿Dejar de enviar correos de vacantes a ${e}?`, keep: "Seguirás recibiendo correos sobre tu solicitud, tu registro y tus turnos.",
    stop: "Dejar de recibir", done: (e: string) => `Listo. No enviaremos correos de vacantes a ${e}.`, undo: "Volver a recibir correos de vacantes",
    back: (e: string) => `Los correos de vacantes a ${e} están activos otra vez.`, bad: "Este enlace no es válido. Abre el enlace de tu correo más reciente.",
    problem: "Algo salió mal. Inténtalo de nuevo.", retry: "Intentar de nuevo", questions: "¿Preguntas? Envíanos un mensaje al",
  },
} as const;

type State = { phase: "loading" | "bad" | "error" | "ready"; email: string; unsubscribed: boolean; changed: boolean };

export default function Unsubscribe() {
  const [params] = useSearchParams();
  const e = params.get("e"), t = params.get("t");
  const { lang } = usePublicLang();
  const tx = TEXT[lang];
  const [s, setS] = useState<State>({ phase: "loading", email: "", unsubscribed: false, changed: false });
  const [busy, setBusy] = useState(false);
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/email-unsubscribe`;
  const headers = { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string };

  const load = async () => {
    if (!e || !t) { setS((p) => ({ ...p, phase: "bad" })); return; }
    setS((p) => ({ ...p, phase: "loading" }));
    try {
      const r = await fetch(`${url}?e=${encodeURIComponent(e)}&t=${encodeURIComponent(t)}`, { headers });
      const d = await r.json().catch(() => ({}));
      if (r.status === 400) { setS((p) => ({ ...p, phase: "bad" })); return; }
      if (!r.ok || !d?.ok) throw new Error("failed");
      setS({ phase: "ready", email: d.email, unsubscribed: !!d.unsubscribed, changed: false });
    } catch { setS((p) => ({ ...p, phase: "error" })); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [e, t]);

  const act = async (action: "unsubscribe" | "resubscribe") => {
    setBusy(true);
    try {
      const r = await fetch(url, { method: "POST", headers, body: JSON.stringify({ e, t, action }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error("failed");
      setS({ phase: "ready", email: d.email, unsubscribed: !!d.unsubscribed, changed: true });
    } catch { setS((p) => ({ ...p, phase: "error" })); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex items-start justify-center px-4 py-10">
      <SEO title={tx.title} description={tx.keep} noIndex />
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Fairfield Response Group</p>
          <LangSwitcher inline />
        </div>
        <Card><CardContent className="p-6 space-y-4">
          <h1 className="text-xl font-semibold flex items-center gap-2"><MailX className="h-5 w-5 text-primary" />{tx.title}</h1>
          {s.phase === "loading" && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />…</p>}
          {s.phase === "bad" && <p role="alert" className="text-sm">{tx.bad}</p>}
          {s.phase === "error" && <div role="alert" className="space-y-3"><p className="text-sm">{tx.problem}</p><Button variant="outline" className="min-h-11" onClick={() => void load()}>{tx.retry}</Button></div>}
          {s.phase === "ready" && !s.unsubscribed && <>
            <p className="text-base">{s.changed ? tx.back(s.email) : tx.ask(s.email)}</p>
            <p className="text-sm text-muted-foreground">{tx.keep}</p>
            <Button className="w-full min-h-12" disabled={busy} onClick={() => void act("unsubscribe")}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{tx.stop}</Button>
          </>}
          {s.phase === "ready" && s.unsubscribed && <>
            <p role="status" className="text-base flex items-start gap-2"><CheckCircle2 className="h-5 w-5 mt-0.5 shrink-0 text-success" /><span>{tx.done(s.email)}</span></p>
            <p className="text-sm text-muted-foreground">{tx.keep}</p>
            <Button variant="outline" className="w-full min-h-11" disabled={busy} onClick={() => void act("resubscribe")}>{tx.undo}</Button>
          </>}
        </CardContent></Card>
        <p className="text-center text-sm text-muted-foreground">{tx.questions} <CompanyTextLink /></p>
      </div>
    </div>
  );
}
