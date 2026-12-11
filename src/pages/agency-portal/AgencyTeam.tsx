import { useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Copy, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAddAgencyWorker, useAgencyProfileLink, useAgencyTeam, type TeamPerson } from '@/hooks/useAgencyPortal';

const GAP: Record<string, string> = { photo: 'Photo', biometric_consent: 'Photo consent', terms: 'Terms', zip: 'Home ZIP', sms_consent: 'Text consent', sex: 'Sex', shirt_size: 'Shirt size', boot_size: 'Boot size' };
const missingText = (p: TeamPerson) => p.missing.filter((g) => g.gap !== 'sms_consent').map((g) => GAP[g.gap] ?? g.gap);

/** The agency's own people: add a worker, see what each profile still needs, and copy a personal profile link to send them. */
export default function AgencyTeam() {
  const team = useAgencyTeam();
  const add = useAddAgencyWorker(), link = useAgencyProfileLink();
  const [form, setForm] = useState({ first: '', last: '', phone: '' });
  const [note, setNote] = useState<string | null>(null);
  const [shown, setShown] = useState<{ id: string; url: string } | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setNote(null);
    add.mutate({ first: form.first.trim(), last: form.last.trim(), phone: form.phone }, {
      onSuccess: (r) => {
        if (r.status === 'added') { toast.success('Added to your team'); setForm({ first: '', last: '', phone: '' }); }
        else if (r.status === 'already_on_team') setNote('Someone with this mobile number is already on your team.');
        else { setNote('Fairfield Response Group will review this person before they are added to your team. You do not need to add them again.'); setForm({ first: '', last: '', phone: '' }); }
      },
      onError: (err) => setNote((err as Error).message),
    });
  };
  const copy = (p: TeamPerson) => link.mutate(p.id, {
    onSuccess: async (r) => {
      const url = `${window.location.origin}${r.path}`;
      setShown({ id: p.id, url });
      try { await navigator.clipboard.writeText(url); toast.success(`Link copied. Send it to ${p.first_name}. It lasts ${r.expires_days} days.`); } catch { toast.message('Copy the link shown under the name.'); }
    },
    onError: (err) => toast.error((err as Error).message),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Team</h1>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><UserPlus className="h-5 w-5" aria-hidden />Add a worker</CardTitle>
          <CardDescription>Add each person once, with their own mobile number. Then send them their profile link so they can add a photo, sizes and the rest themselves.</CardDescription></CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-[1fr_1fr_12rem_auto] sm:items-end" onSubmit={submit}>
            <div className="space-y-1"><Label htmlFor="team-first">First name</Label><Input id="team-first" value={form.first} maxLength={60} required autoComplete="off" onChange={(e) => setForm({ ...form, first: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="team-last">Last name</Label><Input id="team-last" value={form.last} maxLength={60} required autoComplete="off" onChange={(e) => setForm({ ...form, last: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="team-phone">Mobile number</Label><Input id="team-phone" type="tel" inputMode="tel" value={form.phone} required autoComplete="off" onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <Button type="submit" className="min-h-10" disabled={add.isPending}>{add.isPending ? 'Adding…' : 'Add'}</Button>
          </form>
          {note && <p role="status" className="mt-3 rounded-md border p-3 text-sm" data-testid="team-note">{note}</p>}
        </CardContent>
      </Card>

      <section aria-label="Team members" className="space-y-2">
        {team.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : team.isError ? <p role="alert" className="text-sm text-destructive">Could not load your team. Reload to try again.</p> : <>
          <p className="text-sm text-muted-foreground">{team.data!.people.length} {team.data!.people.length === 1 ? 'person' : 'people'}{team.data!.in_review ? ` · ${team.data!.in_review} being reviewed by Fairfield Response Group` : ''}</p>
          {!team.data!.people.length ? <Card><CardContent className="p-6 text-sm text-muted-foreground">Nobody on your team yet. Add your first worker above.</CardContent></Card>
            : <ul className="divide-y rounded-md border" data-testid="agency-team">{team.data!.people.map((p) => {
              const missing = missingText(p);
              return (
                <li key={p.id} className="space-y-2 p-3" data-testid="team-person">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{p.first_name} {p.last_name}</p>
                      <p className="text-sm text-muted-foreground">{p.phone_last4 ? `Mobile ending ${p.phone_last4}` : 'No mobile number on file'}</p>
                    </div>
                    <Button variant="outline" size="sm" className="min-h-10" disabled={link.isPending || !p.phone_last4} onClick={() => copy(p)}><Copy className="mr-1 h-4 w-4" aria-hidden />Copy profile link</Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {missing.length === 0 ? <Badge><CheckCircle2 className="mr-1 h-3 w-3" aria-hidden />Profile complete</Badge> : <Badge variant="outline" className="whitespace-normal text-left">Missing: {missing.join(', ')}</Badge>}
                    {p.link && <span className="text-xs text-muted-foreground">{p.link.completed_at ? 'Link used, profile finished' : p.link.opened_at ? 'Link opened' : `Link created ${new Date(p.link.created_at).toLocaleDateString()}, not opened yet`}</span>}
                  </div>
                  {shown?.id === p.id && <p className="break-all rounded-md border bg-muted/40 p-2 text-xs" data-testid="team-link">{shown.url}</p>}
                </li>
              );
            })}</ul>}
        </>}
      </section>
      <p className="text-sm text-muted-foreground">The link is personal: the worker confirms a code sent to their own mobile before anything is shown. Emergency contact, certifications and ID upload are coming to this page next.</p>
    </div>
  );
}
