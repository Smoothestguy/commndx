import { test, expect } from 'bun:test';
import { availabilityView, availabilityRank, DEFAULT_AVAILABILITY_TEXT } from './availability';
import { DEFAULT_INVITE } from './inviteMessage';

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
  for (const lang of ['en', 'es']) {
    expect(DEFAULT_INVITE[lang]).toContain('{{link}}');
    expect(DEFAULT_INVITE[lang]).toContain('STOP');
  }
});
