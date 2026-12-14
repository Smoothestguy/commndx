import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { collectLabels, wantedIds, watchLabels, sameLabels } from './crumbLabels';

const fakeCache = (queries) => { const subs = new Set(); return {
  reads: 0,
  getAll() { this.reads++; return queries; },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  emit(e) { subs.forEach(fn => fn(e)); }, subs,
}; };
const q = (data) => ({ state: { data } });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

describe('header names', () => {
  test('wanted ids are the last part of each breadcrumb and recent address', () => {
    expect(wantedIds(['/projects', '/projects/p1', '/projects/p1/locations/l1'], ['/personnel/w1?tab=docs', '/projects/p1'])).toEqual(['l1', 'p1', 'projects', 'w1']);
  });
  test('names come from name, title or first and last name, only for wanted ids, up to the same depth', () => {
    const ids = new Set(['p1', 'w1', 't1', 'deep']);
    const out = collectLabels([{ id: 'p1', name: 'Storm' }, { id: 'x', name: 'Other' }, { id: 'w1', first_name: 'Ana', last_name: null }, { rows: [{ id: 't1', title: 'TO 4' }] }], ids, {});
    expect(out).toEqual({ p1: 'Storm', w1: 'Ana', t1: 'TO 4' });
    expect(collectLabels({ a: { b: { c: { d: { id: 'deep', name: 'Too deep' } } } } }, ids, {})).toEqual({});
  });
  test('reads everything once, then only answers that arrived, gathered into one update', async () => {
    const big = q(Array.from({ length: 500 }, (_, i) => ({ id: 'r' + i, name: 'Row ' + i })));
    const cache = fakeCache([big, q([{ id: 'p1', name: 'Storm' }])]);
    const seen = [];
    const stop = watchLabels(cache, ['p1', 'l1'], l => seen.push(l), 10);
    expect(seen).toEqual([{ p1: 'Storm' }]);
    const loc = q(null);
    for (let i = 0; i < 300; i++) cache.emit({ type: 'observerOptionsUpdated', query: big });
    for (let i = 0; i < 50; i++) cache.emit({ type: 'updated', action: { type: 'fetch' }, query: loc });
    loc.state.data = [{ id: 'l1', name: 'Palm Beach' }];
    cache.emit({ type: 'updated', action: { type: 'success' }, query: loc });
    cache.emit({ type: 'updated', action: { type: 'success' }, query: loc });
    expect(seen.length).toBe(1);
    await sleep(30);
    expect(seen).toEqual([{ p1: 'Storm' }, { p1: 'Storm', l1: 'Palm Beach' }]);
    expect(cache.reads).toBe(1);
    cache.emit({ type: 'updated', action: { type: 'success' }, query: loc });
    await sleep(30);
    expect(seen.length).toBe(2); // nothing changed, no extra redraw
    stop();
    expect(cache.subs.size).toBe(0);
  });
  test('stopping cancels a pending update', async () => {
    const cache = fakeCache([]); const seen = [];
    const stop = watchLabels(cache, ['p1'], l => seen.push(l), 10);
    cache.emit({ type: 'updated', action: { type: 'success' }, query: q([{ id: 'p1', name: 'Storm' }]) });
    stop(); await sleep(30);
    expect(seen).toEqual([{}]);
  });
  test('sameLabels', () => { expect(sameLabels({ a: '1' }, { a: '1' })).toBe(true); expect(sameLabels({ a: '1' }, { a: '2' })).toBe(false); expect(sameLabels({}, { a: '1' })).toBe(false); });
  test('the header uses the watcher and never reads every loaded answer on each data event', () => {
    const src = readFileSync('src/components/layout/WorkspaceHeader.tsx', 'utf8');
    expect(src).toContain('watchLabels(');
    expect(src).not.toMatch(/subscribe\(collect\)/);
  });
});
