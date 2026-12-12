import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** A small inline form that asks for a note before an action (cancel a statement). */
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
