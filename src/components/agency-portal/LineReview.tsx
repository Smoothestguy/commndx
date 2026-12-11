import { useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { REVIEW_LABEL, type ReviewedLine } from '@/lib/agencyInvoices';

const VARIANT = { approved: 'default', disputed: 'destructive', resolved: 'secondary', to_review: 'outline', changed: 'outline', none: 'outline' } as const;

/** Where one person's week stands in the review, with the agency's note and FF's answer. `children` holds the buttons of whoever is looking. */
export function LineReviewStatus({ line, children }: { line: ReviewedLine; children?: ReactNode }) {
  const r = line.review;
  if (!r || r.state === 'none') return null;
  return (
    <div className="space-y-2 rounded-md bg-muted/40 p-2" data-testid="line-review">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant={VARIANT[r.state]} className="whitespace-normal text-left">{REVIEW_LABEL[r.state]}</Badge>
        {children}
      </div>
      {(r.state === 'disputed' || r.state === 'resolved') && r.note && <p className="break-words"><span className="text-muted-foreground">Agency note:</span> {r.note}</p>}
      {r.state === 'resolved' && r.resolution_note && <p className="break-words"><span className="text-muted-foreground">Fairfield Response Group answered:</span> {r.resolution_note}</p>}
      {r.state === 'changed' && <p className="text-muted-foreground">You approved {Number(r.reviewed_hours)} hours; the week now shows {line.hours}.</p>}
    </div>
  );
}

/** A small inline form that asks for a note before an action (dispute, answer a dispute). */
export function NoteAction({ id, label, submit, placeholder, busy, onSubmit, variant = 'outline' }: { id: string; label: string; submit: string; placeholder?: string; busy: boolean; onSubmit: (note: string) => void; variant?: 'outline' | 'default' }) {
  const [open, setOpen] = useState(false), [note, setNote] = useState('');
  if (!open) return <Button type="button" size="sm" variant={variant} className="min-h-10" disabled={busy} onClick={() => setOpen(true)}>{label}</Button>;
  return (
    <form className="flex w-full flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSubmit(note.trim()); }}>
      <div className="min-w-0 flex-1 basis-56 space-y-1"><Label htmlFor={id}>{placeholder ?? 'Note'}</Label><Input id={id} value={note} required minLength={2} maxLength={500} autoFocus onChange={(e) => setNote(e.target.value)} /></div>
      <Button type="submit" size="sm" className="min-h-10" disabled={busy || note.trim().length < 2}>{submit}</Button>
      <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => setOpen(false)}>Cancel</Button>
    </form>
  );
}
