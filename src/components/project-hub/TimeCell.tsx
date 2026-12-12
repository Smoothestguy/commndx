import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { isHHmm, isHHmmOut } from '@/lib/assignmentRoles';
import { END_OF_DAY_HINT } from '@/lib/manualTime';

/** Inline military time cell: blank = not here; commits on blur/Enter. Shared by the crew day grid and the roster side panel. */
export function TimeCell({ value, disabled, label, onCommit, endOfDay }: { value: string; disabled?: boolean; label: string; onCommit: (v: string) => Promise<void> | void; endOfDay?: boolean }) {
  const [draft, setDraft] = useState(value.replace(':', ''));
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(value.replace(':', '')), [value]);
  const commit = async () => {
    const v = draft.trim();
    if (v === value.replace(':', '')) return;
    if (!v) { setDraft(value.replace(':', '')); return; }
    const d = v.replace(':', '').padStart(4, '0');
    const hhmm = `${d.slice(0, 2)}:${d.slice(2)}`;
    if (!/^\d{4}$/.test(d) || !(endOfDay ? isHHmmOut(hhmm) : isHHmm(hhmm))) { toast.error(hhmm === '24:00' ? '2400 is only valid as a time out' : END_OF_DAY_HINT); setDraft(value.replace(':', '')); return; }
    setBusy(true); try { await onCommit(hhmm); } catch (e) { toast.error(e instanceof Error ? e.message : 'Save failed'); setDraft(value.replace(':', '')); } finally { setBusy(false); }
  };
  if (disabled) return <span className="tabular-nums">{value.replace(':', '') || '—'}</span>;
  return <Input aria-label={label} inputMode="numeric" maxLength={5} placeholder="—" value={draft} disabled={busy} onChange={e => setDraft(e.target.value.replace(/[^0-9:]/g, ''))} onBlur={() => void commit()} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setDraft(value.replace(':', '')); } }} onClick={e => e.stopPropagation()} className="h-8 w-16 px-1.5 text-center tabular-nums" />;
}
