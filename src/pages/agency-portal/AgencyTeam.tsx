import { useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Copy, MessageSquare, UserPlus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAddAgencyWorker, useAgencyMe, useAgencyProfileLink, useAgencyTeam, useAgencyWorkerContact, type TeamPerson } from '@/hooks/useAgencyPortal';
import { profileLinkMessage, smsHref } from '@/lib/agencyPortal';
import { MISSING_PHOTO, NEEDS_FACE_CONSENT, agencyFormLabel } from '@/lib/agencyGaps';

// Owner rule: the photo is the only item shown as missing (it blocks the badge); everything else on the worker form is one status.
const photoMissing = (p: TeamPerson) => p.missing.some((g) => g.gap === 'photo');
const phoneText = (p: string) => (p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : p);

/** The agency's own people: add a worker, see what each profile still needs, and copy a personal profile link to send them. */
export default function AgencyTeam() {
  const team = useAgencyTeam();
  const add = useAddAgencyWorker(), link = useAgencyProfileLink(), contact = useAgencyWorkerContact();
  const [editing, setEditing] = useState<{ id: string; phone: string; email: string } | null>(null);
  const [form, setForm] = useState({ first: '', last: '', phone: '' });
  const [note, setNote] = useState<string | null>(null);
  const [shown, setShown] = useState<{ id: string; url: string } | null>(null);
  const { user } = useAuth();
  const me = useAgencyMe(user?.id);
  const agencyName = me.data?.agency_name ?? 'Your agency';
  // The agency sends the link from its own phone: the phone's share sheet when there is one, otherwise its texting app. Fairfield never texts it.
  const textIt = (p: TeamPerson) => link.mutate(p.id, {
    onSuccess: async (r) => {
      const url = `${window.location.origin}${r.path}`, text = profileLinkMessage(agencyName, url);
      setShown({ id: p.id, url });
      if (typeof navigator.share === 'function') { try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
      window.location.href = smsHref(p.phone, text);
    },
    onError: (err) => toast.error((err as Error).message),
  });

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
          <CardDescription>Add each person once, with their own mobile number. Then send them their profile link. It opens your agency's own worker form, with your name and logo, in English or Spanish.</CardDescription></CardHeader>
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
              const formDone = p.form_complete ?? !!p.onboarding?.completed_at;
              return (
                <li key={p.id} className="space-y-2 p-3" data-testid="team-person">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{p.first_name} {p.last_name}</p>
                      <p className="break-words text-sm text-muted-foreground" data-testid="team-contact">{[p.phone && phoneText(p.phone), p.email].filter(Boolean).join(' · ') || 'No contact details entered by your agency'}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="ghost" size="sm" className="min-h-10" onClick={() => setEditing({ id: p.id, phone: p.phone ?? '', email: p.email ?? '' })}>{p.phone || p.email ? 'Edit contact' : 'Add contact'}</Button>
                      <Button variant="outline" size="sm" className="min-h-10" disabled={link.isPending || !p.can_link} onClick={() => copy(p)}><Copy className="mr-1 h-4 w-4" aria-hidden />Copy profile link</Button>
                      <Button variant="outline" size="sm" className="min-h-10" disabled={link.isPending || !p.can_link} onClick={() => textIt(p)}><MessageSquare className="mr-1 h-4 w-4" aria-hidden />Text it to them</Button>
                    </div>
                  </div>
                  {editing?.id === p.id && (
                    <form className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end" onSubmit={(e) => { e.preventDefault();
                      contact.mutate(editing, { onSuccess: () => { toast.success('Contact saved'); setEditing(null); }, onError: (err) => toast.error((err as Error).message) }); }}>
                      <div className="space-y-1"><Label htmlFor={`tc-phone-${p.id}`}>Mobile number</Label><Input id={`tc-phone-${p.id}`} type="tel" inputMode="tel" value={editing.phone} autoComplete="off" onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></div>
                      <div className="space-y-1"><Label htmlFor={`tc-email-${p.id}`}>Email</Label><Input id={`tc-email-${p.id}`} type="email" value={editing.email} autoComplete="off" onChange={(e) => setEditing({ ...editing, email: e.target.value })} /></div>
                      <Button type="submit" className="min-h-10" disabled={contact.isPending}>Save</Button>
                      <Button type="button" variant="ghost" className="min-h-10" onClick={() => setEditing(null)}>Cancel</Button>
                      <p className="text-xs text-muted-foreground sm:col-span-4">This is your agency's own record. The profile link code still goes to the mobile number Fairfield Response Group has for this person.</p>
                    </form>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={formDone ? 'default' : 'outline'} className="whitespace-normal text-left" data-testid="team-form-status">{formDone && <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden />}{agencyFormLabel(formDone)}</Badge>
                    {photoMissing(p) && <Badge variant="outline" className="border-warning/60 text-warning" data-testid="team-missing-photo">{MISSING_PHOTO}</Badge>}
                    {p.needs_face_consent && <Badge variant="outline" className="border-warning/60 text-warning" data-testid="team-face-consent">{NEEDS_FACE_CONSENT}</Badge>}
                    {(p.sites ?? []).map((s) => <Badge key={s.name} variant="secondary" className="whitespace-normal text-left" data-testid="team-site">{s.name}: {s.state === 'active' ? 'active on the roster' : 'pending'}</Badge>)}
                    {p.link && <span className="text-xs text-muted-foreground">{p.link.completed_at ? 'Link used, profile finished' : p.link.opened_at ? 'Link opened' : `Link created ${new Date(p.link.created_at).toLocaleDateString()}, not opened yet`}</span>}
                  </div>
                  {p.extras && (p.extras.emergency || p.extras.languages.length > 0 || p.extras.certifications.length > 0) && (
                    <p className="break-words text-sm text-muted-foreground" data-testid="team-extras">{[
                      p.extras.emergency && `Emergency contact: ${p.extras.emergency.name}${p.extras.emergency.relationship ? ` (${p.extras.emergency.relationship})` : ''}, ${phoneText(p.extras.emergency.phone)}`,
                      p.extras.languages.length > 0 && `Languages: ${p.extras.languages.join(', ')}`,
                      p.extras.certifications.length > 0 && `Certifications: ${p.extras.certifications.map((c) => c.name).join(', ')}`,
                    ].filter(Boolean).join(' · ')}</p>
                  )}
                  {shown?.id === p.id && <p className="break-all rounded-md border bg-muted/40 p-2 text-xs" data-testid="team-link">{shown.url}</p>}
                </li>
              );
            })}</ul>}
        </>}
      </section>
      <p className="text-sm text-muted-foreground">The link is personal: the worker confirms a code sent to their own mobile before anything is shown. There they confirm their legal name and email, add a photo with consent, home ZIP, sizes, an emergency contact, languages, and optionally certifications and a photo ID, then accept the site terms. No tax form, bank details or pay are asked: your agency is their employer. "Text it to them" sends the link from your own phone; Fairfield Response Group does not text it. You see contact details only when your agency or the worker entered them.</p>
    </div>
  );
}
