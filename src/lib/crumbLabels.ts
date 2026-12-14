/**
 * Names for the breadcrumb and Recent pages links, read from data the app has already loaded.
 * Only the ids the header is showing are looked for, and only the answers that just arrived are read:
 * reading every loaded answer on every data event froze screens that load many lists at once.
 */
export const lastSegment = (path: string) => path.split('/').at(-1) || '';

/** The ids the header needs a name for: the last part of each breadcrumb and recent-page address. */
export function wantedIds(crumbPaths: string[], recentPaths: string[]) {
  return [...new Set([...crumbPaths.map(lastSegment), ...recentPaths.map(p => lastSegment(p.split('?')[0]))].filter(Boolean))].sort();
}

/** Adds the name of every wanted record found in one answer (same depth and name rules as before). */
export function collectLabels(data: unknown, ids: Set<string>, into: Record<string, string>, depth = 0) {
  if (!data || depth > 3 || !ids.size) return into;
  if (Array.isArray(data)) { for (const v of data) collectLabels(v, ids, into, depth + 1); return into; }
  if (typeof data === 'object') {
    const r = data as Record<string, unknown>;
    if (typeof r.id === 'string' && ids.has(r.id)) {
      const title = typeof r.name === 'string' ? r.name : typeof r.title === 'string' ? r.title : typeof r.first_name === 'string' ? `${r.first_name} ${r.last_name || ''}`.trim() : null;
      if (title) into[r.id] = title;
    }
    for (const v of Object.values(r)) if (v && typeof v === 'object') collectLabels(v, ids, into, depth + 1);
  }
  return into;
}

export function sameLabels(a: Record<string, string>, b: Record<string, string>) {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every(k => a[k] === b[k]);
}

type CacheEvent = { type: string; action?: { type?: string }; query: { state: { data: unknown } } };
type Cache = { getAll(): { state: { data: unknown } }[]; subscribe(fn: (e: CacheEvent) => void): () => void };

/**
 * Keeps the names up to date: one full read when the wanted ids change, then only answers that arrived,
 * gathered for `wait` ms so a screen that loads 90 lists causes a handful of small reads instead of thousands.
 */
export function watchLabels(cache: Cache, ids: string[], onChange: (labels: Record<string, string>) => void, wait = 100) {
  const set = new Set(ids), found: Record<string, string> = {};
  let sent: Record<string, string> | null = null, timer: ReturnType<typeof setTimeout> | null = null;
  const pending = new Set<CacheEvent['query']>();
  const commit = () => { if (!sent || !sameLabels(sent, found)) { sent = { ...found }; onChange(sent); } };
  for (const q of cache.getAll()) collectLabels(q.state.data, set, found);
  commit();
  const flush = () => { timer = null; for (const q of pending) collectLabels(q.state.data, set, found); pending.clear(); commit(); };
  const off = set.size ? cache.subscribe(e => {
    if (e.type !== 'updated' || e.action?.type !== 'success') return;
    pending.add(e.query);
    if (timer == null) timer = setTimeout(flush, wait);
  }) : () => {};
  return () => { off(); if (timer != null) clearTimeout(timer); pending.clear(); };
}
