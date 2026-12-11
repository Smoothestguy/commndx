import { useRef, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CompanyTextLink } from "@/components/contact/TextUs";
import { GATE_TEXT, rememberDays, checkLinkCode, startLinkCode, type LinkKind, type LinkLock } from "@/lib/linkGate";

interface Props {
  kind: LinkKind;
  token: string;
  lang: "en" | "es";
  lock: LinkLock;
  /** The code was accepted and this device is remembered: load the personal part again. */
  onVerified: () => void;
  /** Shown as a quiet link under the button ("Not me"). */
  onNotMe?: () => void;
  notMeLabel?: string;
}

/**
 * The one step between a personal link and anything personal: "Continue as •••-6563" sends a code to the number
 * on file (the visitor never types or sees it), then one field for the code. Phones offer the code above the
 * keyboard (autocomplete="one-time-code"), so it is about one tap.
 */
export function LinkGate({ kind, token, lang, lock, onVerified, onNotMe, notMeLabel }: Props) {
  const t = GATE_TEXT[lang];
  const [challenge, setChallenge] = useState<{ id: string; channel: "sms" | "email"; hint: string } | null>(null);
  const [busy, setBusy] = useState<"send" | "check" | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const checking = useRef(false);
  const callLink = <CompanyTextLink />;

  const send = async () => {
    setBusy("send"); setError(null); setCode("");
    const r = await startLinkCode(kind, token, lang);
    setBusy(null);
    if (r.sent === true) { setChallenge({ id: r.challenge_id, channel: r.channel, hint: r.hint }); return; }
    setError(r.reason === "rate_limited" || r.reason === "locked" ? t.wait(r.minutes) : r.reason === "undeliverable" ? t.undeliverable : r.reason === "no_contact" ? t.noContact : t.unavailable);
  };
  const check = async (value: string) => {
    if (!challenge || checking.current || value.length !== 6) return;
    checking.current = true; setBusy("check"); setError(null);
    const r = await checkLinkCode(challenge.id, value);
    checking.current = false; setBusy(null);
    if (r.verified === true) { onVerified(); return; }
    setCode("");
    if (r.reason === "wrong_code") setError(t.wrong(r.attempts_left));
    else { setChallenge(null); setError(r.reason === "expired" ? t.expired : r.reason === "too_many_attempts" || r.reason === "locked" ? t.wait(r.minutes) : t.unavailable); }
  };

  const notMe = onNotMe && (
    <button type="button" className="mx-auto block min-h-11 text-center text-sm text-muted-foreground underline underline-offset-2" onClick={onNotMe} data-testid="link-gate-not-me">{notMeLabel ?? t.notMeShort}</button>
  );

  if (!lock.channel || !lock.hint) {
    return (
      <div className="space-y-3" data-testid="link-gate">
        <p className="text-sm text-muted-foreground">{t.noContact} {t.call} {callLink}.</p>
        {notMe}
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="link-gate">
      {!challenge ? (
        <>
          <Button type="button" size="lg" className="h-14 w-full text-base font-semibold" disabled={busy === "send"} onClick={() => { void send(); }} data-testid="link-gate-continue">
            {busy === "send" ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t.sending}</> : <span className="tabular-nums">{lock.channel === "sms" ? t.continueAs(lock.hint) : t.continueEmail(lock.hint)}</span>}
          </Button>
          <p className="flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /><span>{lock.channel === "sms" ? t.willText(lock.hint) : t.willEmail(lock.hint)} {t.why}</span></p>
        </>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void check(code); }}>
          <p className="text-sm text-muted-foreground" role="status">{challenge.channel === "sms" ? t.sentSms(challenge.hint) : t.sentEmail(challenge.hint)}</p>
          <div className="space-y-1.5">
            <Label htmlFor="link-gate-code">{t.codeLabel}</Label>
            <Input id="link-gate-code" name="one-time-code" autoFocus inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(v); if (v.length === 6) void check(v); }}
              className="h-14 text-center text-2xl font-semibold tracking-[0.4em] tabular-nums" aria-invalid={!!error} aria-describedby={error ? "link-gate-error" : undefined} data-testid="link-gate-code" />
          </div>
          <Button type="submit" size="lg" className="h-12 w-full text-base font-semibold" disabled={busy !== null || code.length !== 6} data-testid="link-gate-verify">
            {busy === "check" ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t.checking}</> : t.verify}
          </Button>
          <button type="button" className="mx-auto block min-h-11 text-center text-sm text-muted-foreground underline underline-offset-2" disabled={busy !== null} onClick={() => { void send(); }} data-testid="link-gate-resend">{t.resend}</button>
          <p className="text-center text-xs text-muted-foreground">{t.remembered(rememberDays(kind))}</p>
        </form>
      )}
      {error && <p id="link-gate-error" role="alert" className="text-sm font-medium text-destructive" data-testid="link-gate-error">{error}</p>}
      {notMe}
    </div>
  );
}
