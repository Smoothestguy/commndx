import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { sendContactCode, sendText, verifyContactCode, type ContactType, type VerificationContext } from "@/lib/contactVerification";
import { FLOW_TEXT } from "@/lib/applyFlow";
import { waitText, waitTextBoth } from "@/lib/attemptWords";

/** Every lock or wait uses the one owner wording, with the minutes the server gave. */
const WAIT_REASONS = ["locked", "too_many_attempts", "rate_limited"];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: VerificationContext;
  contactType: ContactType;
  contact: string;
  /** Overrides the intro line (e.g. the "already on file" conflict message). */
  intro?: string;
  onVerified: (proofId: string) => void;
  onSkip: () => void;
  /** Overrides the skip button text. */
  skipLabel?: string;
  /** Called once when a code could not be sent (delivery/rate-limit/server). */
  onSendFailed?: (reason: string) => void;
  /** Show every string in this one language (apply flow). Without it the dialog stays bilingual. */
  lang?: "en" | "es";
  /** Onboarding step the dialog was opened from, kept with a failed send so staff know where the person is. */
  step?: number;
}

const reasonText: Record<string, string> = {
  wrong_code: "That code isn't right. / Ese código no es correcto.",
  expired: "That code expired. Send a new one. / El código venció. Envía uno nuevo.",
  unavailable: "We couldn't send a code right now. / No pudimos enviar un código ahora.",
  invalid: "Send a new code. / Envía un código nuevo.",
};

export function ContactCodeDialog({ open, onOpenChange, context, contactType, contact, intro, onVerified, onSkip, skipLabel, onSendFailed, lang, step }: Props) {
  const one = lang ? FLOW_TEXT[lang] : null;
  const sendWords = sendText(lang);
  const reasons: Record<string, string> = { ...(one ? one.codeReasons : reasonText), ...sendWords };
  const why = (reason: string, minutes?: number) => WAIT_REASONS.includes(reason) ? (lang ? waitText(lang, minutes) : waitTextBoth(minutes)) : reasons[reason] ?? reasons.error;
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // A failed send keeps the dialog open with its reason and one button: Try again, or Reload when the page is stale.
  const [sendFailed, setSendFailed] = useState<string | null>(null);
  const sentFor = useRef<string | null>(null);

  const send = async () => {
    setBusy(true); setMessage(null); setSendFailed(null); setCode("");
    const r = await sendContactCode(context, contactType, contact, lang ?? "en", { step });
    setBusy(false);
    if (r.sent === true) setVerificationId(r.verification_id);
    else { const { reason, minutes } = r as { reason: string; minutes?: number }; setVerificationId(null); setMessage(why(reason, minutes)); setSendFailed(reason); onSendFailed?.(reason); }
  };

  useEffect(() => {
    const key = `${contactType}:${contact}`;
    if (open && sentFor.current !== key) { sentFor.current = key; void send(); }
    if (!open) { sentFor.current = null; setVerificationId(null); setCode(""); setMessage(null); setSendFailed(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, contactType, contact]);

  const verify = async () => {
    if (!verificationId || code.length !== 6) return;
    setBusy(true); setMessage(null);
    const r = await verifyContactCode(verificationId, code);
    setBusy(false);
    if (r.verified === true) { onVerified(r.proof_id); onOpenChange(false); return; }
    const { reason, minutes } = r as { reason: string; minutes?: number };
    setMessage(why(reason, minutes));
    if (reason !== "wrong_code") setVerificationId(null);
  };

  const where = one ? (contactType === "email" ? one.codeEmail : one.codePhone) : contactType === "email" ? "email / correo" : "phone / teléfono";
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{one ? one.codeTitle : "Enter your code / Ingresa tu código"}</DialogTitle>
          <DialogDescription>
            {sendFailed ? null : intro ?? (one ? one.codeSentTo(where, contact) : `We sent a 6-digit code to your ${where}: ${contact}`)}
          </DialogDescription>
        </DialogHeader>
        <Input
          inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onKeyDown={(e) => { if (e.key === "Enter") void verify(); }}
          className="text-center text-2xl tracking-[0.5em] h-14" aria-label={one ? one.codeLabel : "Verification code"}
        />
        {message && <p className="text-sm text-destructive" role="alert">{message}</p>}
        {sendFailed && !busy && sendFailed !== "link_inactive" && (
          <Button onClick={sendFailed === "link_locked" ? () => window.location.reload() : send} className="h-12 w-full text-base" data-testid="code-try-again">
            {sendFailed === "link_locked" ? sendWords.reload : sendWords.tryAgain}
          </Button>
        )}
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button onClick={verify} disabled={busy || !verificationId || code.length !== 6} className="w-full">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : one ? one.codeConfirm : "Confirm / Confirmar"}
          </Button>
          {skipLabel && <p className="text-center text-sm text-muted-foreground">{one ? one.codeNoCode : "Didn't get the code? / ¿No recibiste el código?"}</p>}
          <Button variant="outline" onClick={send} disabled={busy} className="w-full">{one ? one.codeResend : "Send a new code / Enviar código nuevo"}</Button>
          <Button variant="ghost" onClick={() => { onSkip(); onOpenChange(false); }} disabled={busy} className="w-full">
            {skipLabel ?? (one ? one.codeCant : "I can't get the code / No recibo el código")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
