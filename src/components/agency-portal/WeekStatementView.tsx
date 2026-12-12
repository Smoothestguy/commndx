import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import { addDays, money, otLine, weekDays, type WeekLine, type WeekStatement } from '@/lib/agencyTaskOrder';
import { formatLocalDate } from '@/lib/dateUtils';

export function WeekPicker({ weekStart, onChange, max }: { weekStart: string; onChange: (w: string) => void; max: string }) {
  const days = weekDays(weekStart);
  return (
    <div className="flex items-center justify-between gap-2" data-testid="week-picker">
      <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="Previous week" onClick={() => onChange(addDays(weekStart, -7))}><ChevronLeft className="h-4 w-4" /></Button>
      <p className="min-w-0 text-center text-sm font-medium">{formatLocalDate(days[0], 'EEE, MMM d')} to {formatLocalDate(days[6], 'EEE, MMM d, yyyy')}</p>
      <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="Next week" disabled={weekStart >= max} onClick={() => onChange(addDays(weekStart, 7))}><ChevronRight className="h-4 w-4" /></Button>
    </div>
  );
}

/** One week of an agency task order at the agency rate: hours per day and what they add up to. Hours only, never punch times. */
export function WeekStatementView({ week: w, lineExtra, hoursOnly }: { week: Omit<WeekStatement, 'lines'> & { lines: WeekLine[] }; lineExtra?: (line: WeekLine) => ReactNode; /** No dollar amounts: the agency's view of a week Fairfield has not finished yet. */ hoursOnly?: boolean }) {
  const days = weekDays(w.week_start);
  const worked = w.lines.filter((l) => l.hours > 0 || l.pending_hours > 0);
  if (!worked.length) return <p className="text-sm text-muted-foreground" data-testid="week-empty">No hours recorded for this week.</p>;
  return (
    <div className="space-y-3" data-testid="week-statement">
      <ul className="divide-y rounded-md border">{worked.map((l) => (
        <li key={l.personnel_id} className="space-y-2 p-3 text-sm" data-testid="week-line">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="min-w-0 break-words font-medium">{l.name} <span className="font-normal text-muted-foreground">· {l.position}</span></p>
            <p className="font-medium">{hoursOnly ? `${Number(l.hours)} h` : money(l.total)}</p>
          </div>
          <ol className="grid grid-cols-7 gap-1 text-center" aria-label={`Hours per day for ${l.name}`}>{days.map((d) => (
            <li key={d} className="rounded border px-0.5 py-1"><span className="block text-[11px] text-muted-foreground">{formatLocalDate(d, 'EEEEE d')}</span><span className={l.days[d] ? 'font-medium' : 'text-muted-foreground'}>{l.days[d] ? Number(l.days[d]) : '–'}</span></li>
          ))}</ol>
          {hoursOnly ? (l.pending_hours > 0 && <p className="break-words text-muted-foreground">{l.pending_hours} more hours are waiting for Fairfield Response Group's approval.</p>) : (
            <p className="break-words text-muted-foreground">
              {l.regular_hours} regular at {money(l.rate)}{l.ot_hours > 0 ? ` · ${l.ot_hours} overtime at ${money(l.rate * l.ot_multiplier)}` : ''}
              {l.per_diem > 0 ? ` · per diem ${l.days_worked} ${l.days_worked === 1 ? 'day' : 'days'} ${money(l.per_diem)}` : ''}{l.lodging > 0 ? ` · lodging ${money(l.lodging)}` : ''}
              {l.pending_hours > 0 ? ` · ${l.pending_hours} hours not approved yet (not counted)` : ''}
            </p>
          )}
          {lineExtra?.(l)}
        </li>
      ))}</ul>
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border bg-muted/40 p-3 text-sm">
        <span className="text-muted-foreground">{w.hours} approved hours · overtime: {otLine(w).toLowerCase()}</span>
        {!hoursOnly && <span className="text-base font-semibold" data-testid="week-total">Week total {money(w.total)}</span>}
      </div>
    </div>
  );
}
