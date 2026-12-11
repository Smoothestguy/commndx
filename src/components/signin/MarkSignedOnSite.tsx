import { useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { ON_SITE_REASONS, onSiteStampPng } from '@/lib/onSiteStamp';

type Target =
  | { kind: 'timesheet'; locationId: string; personnelId: string; date: string }
  | { kind: 'document'; signatureId: string };

/**
 * Supervisor fallback when a worker cannot sign by link (no phone, no signal, cannot get the code).
 * Admins and managers only (the server checks). A reason is required; the supervisor's name, the time and the
 * reason are logged, and the signature box shows a "Signed on site" stamp instead of a drawn signature.
 */
export function MarkSignedOnSite({ target, name, what, onDone, disabled }: { target: Target; name: string; what: string; onDone: () => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [busy, setBusy] = useState(false);
  const submit = async () => {
    if (reason.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id; if (!uid) throw new Error('Sign in again');
      const { data: me } = await supabase.from('profiles').select('first_name,last_name').eq('id', uid).maybeSingle();
      const supervisor = `${me?.first_name ?? ''} ${me?.last_name ?? ''}`.trim() || auth.user?.email || 'Supervisor';
      const stamp_png_base64 = onSiteStampPng(supervisor);
      const { data, error } = target.kind === 'timesheet'
        ? await supabase.functions.invoke('timesheet-signature', { body: { action: 'mark_onsite', location_id: target.locationId, personnel_id: target.personnelId, date: target.date, reason: reason.trim(), stamp_png_base64 } })
        : await supabase.functions.invoke('document-sign', { body: { action: 'mark_onsite', signature_id: target.signatureId, reason: reason.trim(), stamp_png_base64 } });
      if (error) throw new Error(error instanceof FunctionsHttpError ? (await error.context.json().catch(() => null))?.error || 'Could not save' : 'Could not save');
      if (data?.error) throw new Error(data.error);
      toast.success(data?.already ? `${name} already signed` : `${name} marked signed on site`);
      setOpen(false); setReason(''); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  };
  return <>
    <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Mark ${name} signed on site`} onClick={() => setOpen(true)}><UserCheck className="h-3.5 w-3.5 mr-1" />Mark signed on site</Button>
    <Dialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}><DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Mark signed on site</DialogTitle><DialogDescription>{name} · {what}. Use this only when you saw the person sign or confirm in person. Your name, the time and the reason are recorded, and the signature box will show a “Signed on site” stamp.</DialogDescription></DialogHeader>
      <div className="flex flex-wrap gap-2">{ON_SITE_REASONS.map(r => <Button key={r} type="button" size="sm" variant={reason === r ? 'default' : 'outline'} onClick={() => setReason(r)}>{r}</Button>)}</div>
      <Textarea aria-label="Reason" placeholder="Reason (required)" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} />
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button><Button disabled={busy || reason.trim().length < 3} onClick={() => void submit()}>{busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Mark signed</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}
