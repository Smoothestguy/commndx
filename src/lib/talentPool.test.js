import { test, expect } from 'bun:test';
import { availabilityView, availabilityRank, DEFAULT_AVAILABILITY_TEXT } from './availability';
import { defaultRecallSelection, isRecallSelectable, openHeadcount, DEFAULT_RECALL_TEXT } from './recall';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

test('availability older than 30 days is stale; unknown never is', () => {
  expect(availabilityView({ availability_status: 'available', availability_updated_at: daysAgo(29) }, NOW)).toMatchObject({ key: 'available', stale: false });
  expect(availabilityView({ availability_status: 'available', availability_updated_at: daysAgo(31) }, NOW)).toMatchObject({ key: 'available', stale: true });
  expect(availabilityView({ availability_status: 'unknown', availability_updated_at: null }, NOW)).toMatchObject({ key: 'unknown', stale: false });
});

test('reply 2 shows as Soon with its date; reply 3 as Not now', () => {
  expect(availabilityView({ availability_status: 'available_soon', availability_updated_at: daysAgo(1), available_from: '2026-12-24' }, NOW)).toMatchObject({ key: 'soon', label: 'Soon', detail: 'from Dec 24' });
  expect(availabilityView({ availability_status: 'unavailable', availability_updated_at: daysAgo(1) }, NOW).label).toBe('Not now');
});

test('recall availability order: available > soon > unknown > unavailable', () => {
  const order = ['unavailable', 'unknown', 'available_soon', 'available'].sort((a, b) => availabilityRank(a) - availabilityRank(b));
  expect(order).toEqual(['available', 'available_soon', 'unknown', 'unavailable']);
});

test('default check-in text offers 1/2/3 and STOP', () => {
  expect(DEFAULT_AVAILABILITY_TEXT).toBe('Fairfield Response Group: are you available for deployment work? Reply 1 = now, 2 = in 2 weeks, 3 = not now. Reply STOP to opt out.');
  expect(DEFAULT_RECALL_TEXT).toContain('{link}');
  expect(DEFAULT_RECALL_TEXT).toContain('Reply STOP');
});

const cand = (id, rank, over = {}) => ({ personnel_id: id, rank, can_text: true, already_applied: false, invited_at: null, ...over });

test('recall default selection is the top N textable people, N = open headcount', () => {
  const rows = [cand('c', 3), cand('a', 1), cand('b', 2, { can_text: false }), cand('d', 4), cand('e', 5)];
  expect(openHeadcount(5, 3)).toBe(2);
  expect(openHeadcount(2, 4)).toBe(0);
  expect(defaultRecallSelection(rows, 2, NOW)).toEqual(['a', 'c']);
  expect(defaultRecallSelection(rows, 0, NOW)).toEqual([]);
});

test('recall never pre-selects people who applied or were texted in the last 7 days', () => {
  expect(isRecallSelectable(cand('a', 1, { already_applied: true }), NOW)).toBe(false);
  expect(isRecallSelectable(cand('a', 1, { invited_at: daysAgo(3) }), NOW)).toBe(false);
  expect(isRecallSelectable(cand('a', 1, { invited_at: daysAgo(8) }), NOW)).toBe(true);
});
