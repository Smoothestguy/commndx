// Pure rules of the watcher's bell notices.
export type Issue = { issue_key: string; kind: string; summary: string; link: string | null; personnel_id: string | null; once: boolean };
/** Issues about past data (an old shift, a past week) are noticed once: they are stored under this fixed day. */
export const ONCE_DAY = '2000-01-01';
const chicago = (d: Date) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }; };
/** The digest goes out on the first check at or after 7 AM Central, once per Central day. */
export function digestDue(now: Date, lastDigestAt: string | null): boolean {
  const n = chicago(now); if (n.hour < 7) return false;
  return !lastDigestAt || chicago(new Date(lastDigestAt)).day !== n.day;
}
const LABEL: [string, string, string][] = [['onboarding_code', 'onboarding code problem', 'onboarding code problems'], ['onboarding_stuck', 'person stuck in onboarding', 'people stuck in onboarding'], ['no_show', 'no-show', 'no-shows'], ['late', 'late arrival', 'late arrivals'], ['not_left', 'person who had not left', 'people who had not left'], ['message_failed', 'undelivered message', 'undelivered messages'], ['clock', 'time record to check', 'time records to check'], ['closed_site', 'closed site with people on its roster', 'closed sites with people on their roster']];
export function digestText(kinds: string[]): string {
  const parts = LABEL.map(([k, one, many]) => { const n = kinds.filter((x) => x === k).length; return n ? `${n} ${n === 1 ? one : many}` : null; }).filter(Boolean);
  return parts.length ? `In the last 24 hours: ${parts.join(', ')}.` : 'Nothing was flagged in the last 24 hours.';
}
