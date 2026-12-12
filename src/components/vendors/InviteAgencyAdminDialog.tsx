import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { previewAgencyInvite, useSendAgencyInvite, type AgencyUserRow, type InvitePreview } from '@/hooks/useAgencyPortal';

/**
 * Invite an agency admin (or resend to one who has not signed in): staff fill the form, read the exact email
 * and text, then press Send. Nothing goes out before that.
 */
export function InviteAgencyAdminDialog({ vendorId, vendorName, resend, onClose }: { vendorId: string; vendorName: string; resend?: AgencyUserRow | null; onClose: () => void }) {
  const [form, setForm] = useState({ full_name: resend?.full_name ?? '', email: resend?.email ?? '', phone: resend?.phone ?? '' });
  const [language, setLanguage] = useState<'en' | 'es'>('en');
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const load = useMutation({ mutationFn: (lang: 'en' | 'es') => previewAgencyInvite({ vendor_id: vendorId, full_name: form.full_name.trim(), language: lang }),
    onSuccess: setPreview, onError: (e) => toast.error((e as Error).message) });
  const send = useSendAgencyInvite(vendorId);
  const digits = form.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const ready = form.full_name.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()) && digits.length === 10;
  const pick = (lang: 'en' | 'es') => { setLanguage(lang); if (preview) load.mutate(lang); };
  const go = () => send.mutate(resend ? { id: resend.id, language } : { full_name: form.full_name.trim(), email: form.email.trim(), phone: form.phone, language }, {
    onSuccess: (r) => {
      if (r.test) toast.success('Made-up agency: the account was added, and no email or text was sent.');
      else if (r.email_ok && r.text_ok) toast.success('Invitation sent by email and text.');
      else toast.warning(`Invitation saved. ${r.email_ok ? 'Email sent' : 'The email failed'}; ${r.text_ok ? 'text sent' : r.text_ok === null ? 'no mobile number to text' : 'the text failed'}. You can press Resend or copy the sign-in link.`);
      onClose();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const busy = load.isPending || send.isPending;

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" data-testid="agency-invite-dialog">
        <DialogHeader>
          <DialogTitle>{resend ? 'Resend invitation' : 'Invite agency admin'}</DialogTitle>
          <DialogDescription>{vendorName}. Nothing is sent until you press Send. The invitation lasts 14 days.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ready) load.mutate(language); }}>
          <div className="space-y-1"><Label htmlFor="inv-name">Name</Label><Input id="inv-name" value={form.full_name} maxLength={120} required disabled={!!resend || !!preview} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="inv-email">Email</Label><Input id="inv-email" type="email" value={form.email} required disabled={!!resend || !!preview} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="inv-phone">Mobile (required)</Label><Input id="inv-phone" type="tel" inputMode="tel" value={form.phone} required disabled={!!resend || !!preview} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <p className="text-xs text-muted-foreground">Agency admins sign in with a code by email and a second code texted to this number.</p></div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>Role: <strong>Agency admin</strong></span>
            <div role="group" aria-label="Language" className="flex gap-1">
              {(['en', 'es'] as const).map((l) => <Button key={l} type="button" size="sm" variant={language === l ? 'default' : 'outline'} aria-pressed={language === l} disabled={busy} onClick={() => pick(l)}>{l === 'en' ? 'English' : 'Español'}</Button>)}
            </div>
          </div>
          {!preview && <Button type="submit" className="min-h-10 w-full" disabled={!ready || busy}>{load.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Preview invitation</Button>}
        </form>
        {preview && (
          <div className="space-y-3" data-testid="agency-invite-preview">
            <div className="space-y-1 rounded-md border p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Email to {form.email.trim()}</p>
              <p className="break-words text-sm font-medium">{preview.email.subject}</p>
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words font-sans text-sm text-muted-foreground">{preview.email.text}</pre>
            </div>
            <div className="space-y-1 rounded-md border p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Text to {form.phone}</p>
              <p className="break-words text-sm" data-testid="agency-invite-text">{preview.text}</p>
            </div>
            {preview.test && <p className="text-sm text-muted-foreground">This is a made-up test agency: pressing Send adds the account but sends no email and no text.</p>}
          </div>
        )}
        <DialogFooter className="gap-2">
          {preview && !resend && <Button type="button" variant="ghost" disabled={busy} onClick={() => setPreview(null)}>Edit details</Button>}
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          {preview && <Button type="button" disabled={busy} onClick={go}>{send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" aria-hidden />}Send</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
