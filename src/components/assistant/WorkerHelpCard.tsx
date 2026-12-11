import { useEffect, useState } from "react";
import { LifeBuoy, PhoneCall, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { HelpChat, type HelpMsg } from "./HelpChat";
import { askStaffToCall, askWorker, deleteWorkerChat, HELP_TEXT, helpStatus, workerHistory } from "@/lib/assistant";

/** Worker help: answers only about the signed-in worker's own record. The one thing it can do is ask staff to call. */
export function WorkerHelpCard({ lang }: { lang: "en" | "es" }) {
  const t = HELP_TEXT[lang];
  const [open, setOpen] = useState(false), [messages, setMessages] = useState<HelpMsg[]>([]), [chatId, setChatId] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => { let live = true; void helpStatus().then((r) => { if (live) setOn(r.worker); }); return () => { live = false; }; }, []);
  const [reason, setReason] = useState(""), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) return; let live = true; void workerHistory().then((h) => { if (live && h.messages.length) { setChatId(h.chat_id); setMessages(h.messages.map((m) => ({ id: m.id, role: m.role, content: m.content }))); } }); return () => { live = false; }; }, [open]);
  if (!on) return null;
  if (!open) return <Button variant="outline" className="h-11 w-full justify-start gap-2 sm:w-auto" onClick={() => setOpen(true)} data-testid="worker-help-open"><LifeBuoy className="h-4 w-4" />{t.open}</Button>;
  const call = async () => { setBusy(true); const ok = await askStaffToCall(reason || [...messages].reverse().find((m) => m.role === "user")?.content || ""); setBusy(false); setNote(ok ? t.callSent : t.callFailed); if (ok) setReason(""); };
  const wipe = async () => { setBusy(true); const ok = await deleteWorkerChat(); setBusy(false); if (ok) { setMessages([]); setChatId(null); setNote(t.deleted); } };
  return (
    <Card data-testid="worker-help">
      <CardContent className="flex max-h-[70vh] min-h-[320px] flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-base font-semibold"><LifeBuoy className="h-5 w-5" />{t.workerTitle}</p>
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>{t.close}</Button>
        </div>
        <HelpChat lang={lang} intro={t.workerIntro} examples={t.examplesWorker} messages={messages} onMessages={(m) => { setMessages(m); setNote(null); }}
          ask={async (q) => { const r = await askWorker(q, chatId, lang); if (r.chat_id) setChatId(r.chat_id); return r; }}
          footer={<div className="space-y-2 border-t pt-3">
            <Input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder={t.callReason} aria-label={t.callReason} className="h-11" />
            <div className="flex flex-wrap gap-2">
              <Button className="h-11 flex-1 gap-2" disabled={busy} onClick={call} data-testid="worker-call-me"><PhoneCall className="h-4 w-4" />{t.callMe}</Button>
              {!!messages.length && <Button variant="outline" className="h-11 gap-2" disabled={busy} onClick={wipe} data-testid="worker-delete-chat"><Trash2 className="h-4 w-4" />{t.deleteChat}</Button>}
            </div>
            {note && <p role="status" className="text-sm font-medium">{note}</p>}
          </div>} />
      </CardContent>
    </Card>
  );
}
