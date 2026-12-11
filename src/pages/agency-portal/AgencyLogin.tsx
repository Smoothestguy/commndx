import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { checkAgencyCode, checkAgencyPhoneCode, resendAgencyPhoneCode, startAgencySignIn, useAgencyMe, type CodeCheck } from '@/hooks/useAgencyPortal';
import { useCompanyContact } from '@/lib/companyContact';
import { waitText } from '@/lib/attemptWords';
import { SEO } from '@/components/SEO';

/** Agency portal sign-in: the invited email, then the 6-digit code sent to it. No password. */
export default function AgencyLogin() {
  const { user } = useAuth();
  const me = useAgencyMe(user?.id);
  const navigate = useNavigate();
  const contact = useCompanyContact();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [phoneStep, setPhoneStep] = useState<{ id: string; last4: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (user && me.data) return <Navigate to="/vendor/agency" replace />;
  const refused = (r: { reason?: string; minutes?: number; left?: number }) =>
    r.reason === 'locked' || r.reason === 'rate_limited' ? waitText('en', r.minutes, contact.display)
      : r.reason === 'expired' ? 'That code has expired. Ask for a new one.'
      : r.reason === 'no_phone' ? 'Agency admins sign in with a second code by text, and no mobile number is on file for you. Ask your Fairfield Response Group contact to add it.'
      : r.reason === 'unavailable' ? 'We could not send the code. Try again in a moment.'
      : r.reason === 'no_access' ? 'This email does not have agency portal access. Ask your Fairfield Response Group contact.'
      : `That code is not right.${typeof r.left === 'number' && r.left > 0 ? ` ${r.left} ${r.left === 1 ? 'try' : 'tries'} left.` : ''}`;

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault(); setBusy(true); setNote(null);
    try { const r = await startAgencySignIn(email.trim()); if (r.sent && r.verification_id) { setPending(r.verification_id); setPhoneStep(null); setCode(''); } else setNote(refused(r)); }
    catch (err) { setNote((err as Error).message); } finally { setBusy(false); }
  };
  const check = async (e: React.FormEvent) => {
    e.preventDefault(); if (!pending) return; setBusy(true); setNote(null);
    try {
      const r: CodeCheck = phoneStep ? await checkAgencyPhoneCode(email.trim(), phoneStep.id, code) : await checkAgencyCode(pending, code);
      if (r.step === 'phone' && r.verification_id) { setPhoneStep({ id: r.verification_id, last4: r.phone_last4 ?? '' }); setCode(''); return; }
      if (!r.verified || !r.access_token || !r.refresh_token) { setNote(refused(r)); return; }
      const { error } = await supabase.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token });
      if (error) throw error;
      navigate('/vendor/agency', { replace: true });
    } catch (err) { setNote((err as Error).message || 'Something went wrong. Try again.'); } finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <SEO title="Agency portal sign-in" description="Sign in to the staffing agency portal." noIndex />
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Staffing agency portal</CardTitle>
          <CardDescription>For staffing agencies working with Fairfield Response Group.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!pending ? (
            <form className="space-y-4" onSubmit={send}>
              <div className="space-y-1"><Label htmlFor="agency-email">Work email</Label>
                <Input id="agency-email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <Button type="submit" className="min-h-11 w-full" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Email me a code</Button>
              <p className="text-sm text-muted-foreground">Access is by invitation. Use the email your Fairfield Response Group contact added.</p>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={check}>
              {phoneStep ? <p className="text-sm" data-testid="agency-phone-step">Step 2 of 2: we texted a second 6-digit code to your mobile ending in <span className="font-medium">{phoneStep.last4}</span>. It lasts 10 minutes.</p>
                : <p className="text-sm">If <span className="break-all font-medium">{email.trim()}</span> has portal access, a 6-digit code is on its way. It lasts 10 minutes.</p>}
              <div className="space-y-1"><Label htmlFor="agency-code">{phoneStep ? '6-digit code from the text' : '6-digit code from the email'}</Label>
                <Input id="agency-code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="text-center text-xl tracking-widest" /></div>
              <Button type="submit" className="min-h-11 w-full" disabled={busy || code.length !== 6}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Sign in</Button>
              <div className="flex flex-wrap justify-between gap-2">
                <Button type="button" variant="ghost" className="min-h-10" disabled={busy} onClick={() => { if (!phoneStep) return void send(); setBusy(true); setNote(null); resendAgencyPhoneCode(email.trim()).then((r) => { if (r.step === 'phone' && r.verification_id) { setPhoneStep({ id: r.verification_id, last4: r.phone_last4 ?? '' }); setCode(''); } else setNote(refused(r)); }).catch((e) => setNote((e as Error).message)).finally(() => setBusy(false)); }}>Send a new code</Button>
                <Button type="button" variant="ghost" className="min-h-10" disabled={busy} onClick={() => { setPending(null); setPhoneStep(null); setNote(null); }}>Use another email</Button>
              </div>
            </form>
          )}
          {note && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" data-testid="agency-login-note">{note}</p>}
        </CardContent>
      </Card>
    </main>
  );
}
