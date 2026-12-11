// One alert per outage, one "back up" message, nothing in between.
// Pure rules so the alerting can be tested without a database, a site or a phone.
export type UptimeState = {
  status: 'up' | 'down';
  misses: number;
  first_miss_at: string | null;
  alerted: boolean;
  last_check_at: string | null;
  last_ok_at: string | null;
  detail: string | null;
};
export type UptimeAction =
  | { kind: 'none' }
  | { kind: 'alert'; since: string; detail: string }
  | { kind: 'recovered'; since: string; minutes: number }
  | { kind: 'gap'; from: string; minutes: number };

export const MISSES_BEFORE_ALERT = 2;
/** The check runs every 2 minutes; a silence longer than this means the checks themselves stopped (for example the scheduler's database was down). */
export const GAP_MINUTES = 7;
export const INITIAL: UptimeState = { status: 'up', misses: 0, first_miss_at: null, alerted: false, last_check_at: null, last_ok_at: null, detail: null };

const minutesBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));

export function nextUptime(prev: UptimeState | null | undefined, ok: boolean, detail: string, nowIso: string): { state: UptimeState; actions: UptimeAction[] } {
  const p: UptimeState = { ...INITIAL, ...(prev ?? {}) };
  const actions: UptimeAction[] = [];
  // Checks stopped for a while and nobody was told: report it once, when they resume.
  if (p.last_check_at && !p.alerted) {
    const silent = minutesBetween(p.last_check_at, nowIso);
    if (silent >= GAP_MINUTES) actions.push({ kind: 'gap', from: p.last_check_at, minutes: silent });
  }
  if (ok) {
    if (p.alerted) actions.push({ kind: 'recovered', since: p.first_miss_at ?? nowIso, minutes: minutesBetween(p.first_miss_at ?? nowIso, nowIso) });
    return { state: { status: 'up', misses: 0, first_miss_at: null, alerted: false, last_check_at: nowIso, last_ok_at: nowIso, detail: null }, actions };
  }
  const misses = p.misses + 1;
  const first = p.first_miss_at ?? nowIso;
  const alertNow = misses >= MISSES_BEFORE_ALERT && !p.alerted;
  if (alertNow) actions.push({ kind: 'alert', since: first, detail });
  return {
    state: { status: misses >= MISSES_BEFORE_ALERT ? 'down' : p.status, misses, first_miss_at: first, alerted: p.alerted || alertNow, last_check_at: nowIso, last_ok_at: p.last_ok_at, detail },
    actions,
  };
}

/** How stale the remembered check time may get before a steady "up" is written again; must stay well under GAP_MINUTES. */
export const HEARTBEAT_MINUTES = 3.5;
/** Whether this run has to be remembered: anything changed, something is being sent, or the heartbeat is due. */
export function needsSave(prev: UptimeState | null | undefined, next: UptimeState, actions: number, nowIso: string): boolean {
  const p: UptimeState = { ...INITIAL, ...(prev ?? {}) };
  if (actions > 0 || !p.last_check_at) return true;
  if (p.status !== next.status || p.misses !== next.misses || p.alerted !== next.alerted || p.first_miss_at !== next.first_miss_at || p.detail !== next.detail) return true;
  return Date.parse(nowIso) - Date.parse(p.last_check_at) >= HEARTBEAT_MINUTES * 60000;
}

const hhmm = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' }).format(new Date(iso));

export function uptimeMessage(a: UptimeAction): { title: string; text: string } | null {
  if (a.kind === 'alert') return { title: 'Site alert: check failing', text: `Command X alert: ${a.detail}. Failing since ${hhmm(a.since)} CT. You will get one more text when it is back up.` };
  if (a.kind === 'recovered') return { title: 'Site alert: back up', text: `Command X: back up. The problem lasted about ${a.minutes} min (from ${hhmm(a.since)} CT).` };
  if (a.kind === 'gap') return { title: 'Site alert: checks stopped for a while', text: `Command X: the automatic checks did not run for ${a.minutes} min (from ${hhmm(a.from)} CT). The database may have been unavailable during that time.` };
  return null;
}
