import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AssistantAnswer } from "./AssistantAnswer";
import { HELP_TEXT, type AssistantReply } from "@/lib/assistant";

export type HelpMsg = { id: string; role: "user" | "assistant"; content: string };
/** The small chat used by the worker help and the apply-page help. It only shows text; links are never live here. */
export function HelpChat({ lang, intro, examples, messages, onMessages, ask, footer }: {
  lang: "en" | "es"; intro: string; examples: readonly string[]; messages: HelpMsg[]; onMessages: (m: HelpMsg[]) => void;
  ask: (question: string, all: HelpMsg[]) => Promise<AssistantReply>; footer?: ReactNode;
}) {
  const t = HELP_TEXT[lang];
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages, busy]);
  const send = async (q: string) => {
    const question = q.trim(); if (!question || busy) return;
    const next = [...messages, { id: crypto.randomUUID(), role: "user" as const, content: question }];
    onMessages(next); setText(""); setBusy(true);
    const r = await ask(question, next);
    onMessages([...next, { id: crypto.randomUUID(), role: "assistant", content: r.content }]); setBusy(false);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-live="polite" data-testid="help-messages">
        {!messages.length && <>
          <p className="text-sm text-muted-foreground">{intro}</p>
          <div className="flex flex-wrap gap-2">{examples.map((e) => <Button key={e} type="button" variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal text-left" onClick={() => send(e)}>{e}</Button>)}</div>
        </>}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "ml-8 rounded-2xl rounded-br-md bg-primary px-3 py-2 text-sm text-primary-foreground" : "mr-8 rounded-2xl rounded-bl-md bg-muted px-3 py-2 text-foreground"} data-testid={`help-${m.role}`}>
            {m.role === "user" ? <span className="break-words">{m.content}</span> : <AssistantAnswer content={m.content} linkable={false} />}
          </div>
        ))}
        {busy && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t.thinking}</p>}
        <div ref={end} />
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <Input value={text} onChange={(e) => setText(e.target.value.slice(0, 600))} placeholder={t.placeholder} aria-label={t.placeholder} className="h-11 text-base" />
        <Button type="submit" disabled={busy || !text.trim()} className="h-11 shrink-0" aria-label={t.send}><Send className="h-4 w-4" /></Button>
      </form>
      {footer}
      <p className="text-xs text-muted-foreground">{t.privacy}</p>
    </div>
  );
}
