import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AgencyOutlet } from '@/components/agency-portal/AgencyShell';
import { useAgencySettings, useSaveAgencySettings } from '@/hooks/useAgencyPortal';
import { LOGO_TYPES, canOpen, logoProblem } from '@/lib/agencyAccounts';

const fail = (e: unknown) => toast.error((e as Error).message);
const asDataUrl = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('The image could not be read')); r.readAsDataURL(f); });

/** Agency admin only: the logo and the name, contact and phone the agency shows in its portal and on its workers' pages. */
export default function AgencySettings() {
  const { me } = useOutletContext<AgencyOutlet>();
  const allowed = canOpen(me.role, 'settings');
  const q = useAgencySettings(undefined, allowed);
  const save = useSaveAgencySettings();
  const file = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ display_name: '', contact_name: '', contact_phone: '' });
  useEffect(() => { if (q.data) setForm({ display_name: q.data.display_name, contact_name: q.data.contact_name, contact_phone: q.data.contact_phone }); }, [q.data?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!allowed) return <p role="alert" className="rounded-md border p-4 text-sm">Agency settings are for your agency admin.</p>;
  const pick = async (f?: File) => {
    if (!f) return;
    const problem = logoProblem(f);
    if (problem) { toast.error(problem); return; }
    try { save.mutate({ kind: 'logo', data: await asDataUrl(f) }, { onSuccess: () => toast.success('Logo saved'), onError: fail }); } catch (e) { fail(e); }
    if (file.current) file.current.value = '';
  };
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold">Agency settings</h1><p className="text-sm text-muted-foreground">Shown in your portal and on your workers' invite and onboarding pages, next to "for Fairfield Response Group".</p></div>
      {q.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" /> : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Could not load your settings. Reload to try again.</p> : <>
        <Card>
          <CardHeader><CardTitle className="text-lg">Logo</CardTitle><CardDescription>PNG, JPEG or WebP, up to 2 MB. It is stored privately.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap items-center gap-4">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-md border bg-white p-2" data-testid="agency-logo-box">
              {q.data.logo_url ? <img src={q.data.logo_url} alt={`${q.data.display_name || q.data.vendor_name} logo`} className="max-h-full max-w-full object-contain" /> : <span className="text-center text-xs text-neutral-500">No logo yet</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={file} id="agency-logo-file" type="file" accept={LOGO_TYPES.join(',')} className="sr-only" aria-label="Choose a logo image" onChange={(e) => void pick(e.target.files?.[0])} />
              <Button type="button" className="min-h-10" disabled={save.isPending} onClick={() => file.current?.click()}>{save.isPending ? 'Saving…' : q.data.logo_url ? 'Replace logo' : 'Upload logo'}</Button>
              {q.data.logo_url && <Button type="button" variant="outline" className="min-h-10" disabled={save.isPending} onClick={() => save.mutate({ kind: 'logo_remove' }, { onSuccess: () => toast.success('Logo removed'), onError: fail })}>Remove</Button>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-lg">Company information</CardTitle><CardDescription>Fairfield Response Group has you on file as {q.data.vendor_name}. Changing the name shown here does not change that record.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ kind: 'info', ...form }, { onSuccess: () => toast.success('Settings saved'), onError: fail }); }}>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="as-name">Name shown</Label><Input id="as-name" value={form.display_name} maxLength={120} placeholder={q.data.vendor_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="as-contact">Contact person</Label><Input id="as-contact" value={form.contact_name} maxLength={120} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="as-phone">Phone</Label><Input id="as-phone" type="tel" inputMode="tel" value={form.contact_phone} maxLength={30} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} /></div>
              <div className="sm:col-span-2"><Button type="submit" className="min-h-10" disabled={save.isPending}>Save</Button></div>
            </form>
          </CardContent>
        </Card>
      </>}
    </div>
  );
}
