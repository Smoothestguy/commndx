import { expect, test } from 'bun:test';
import { matchesRosterFilter, rosterRowStatus, rosterCounts, phoneLast4, lastText, hoursSoFar } from './rosterTable';

test('status: booked, checked in, on site, can\'t make it, unassigned', () => {
  expect(rosterRowStatus({ onRoster: true, checkin: 'booked' })).toBe('booked');
  expect(rosterRowStatus({ onRoster: true })).toBe('booked');
  expect(rosterRowStatus({ onRoster: true, checkin: 'checked_in' })).toBe('checked_in');
  expect(rosterRowStatus({ onRoster: true, checkin: 'kept' })).toBe('checked_in');
  expect(rosterRowStatus({ onRoster: true, checkin: 'checked_in', stayToday: true })).toBe('on_site');
  expect(rosterRowStatus({ onRoster: false, checkin: 'cant_make_it' })).toBe('cant_make_it');
  expect(rosterRowStatus({ onRoster: false, checkin: 'unassigned_no_checkin' })).toBe('unassigned');
  expect(rosterRowStatus({ onRoster: true, demobilized: true, stayToday: true })).toBe('unassigned');
  expect(rosterRowStatus({ onRoster: true, pending: true, checkin: 'checked_in' })).toBe('pending');
});

const base = { onRoster: true, pending: false, crew: 'unset', status: 'booked', checkin: null, stayToday: false, late: false, notArrived: false, onboardingDone: true, wantsBack: false, callList: false, needsReview: false, phoneMissing: false, textFailed: false };
test('summary counts: pending people count only under Total and Onboarding incomplete; off-roster people are not in Total', () => {
  const n = rosterCounts([
    { ...base, crew: 'day', checkin: 'checked_in', status: 'on_site', stayToday: true },
    { ...base, crew: 'night', late: true },
    { ...base, notArrived: true },
    { ...base, pending: true, crew: 'day', status: 'pending', onboardingDone: false },
    { ...base, onRoster: false, status: 'unassigned', checkin: 'unassigned_no_checkin', wantsBack: true },
  ]);
  expect(n.total).toBe(4);
  expect([n.day, n.night, n.unset]).toEqual([1, 1, 1]);
  expect([n.checked_in, n.on_site, n.late, n.not_arrived]).toEqual([1, 1, 1, 1]);
  expect(n.onboarding).toBe(1);
  expect(n.wants_back).toBe(1);
  expect(n.unassigned).toBe(1);
});

test('phone shows the last four digits only', () => {
  expect(phoneLast4('(561) 555-0142')).toBe('•0142');
  expect(phoneLast4('')).toBe('');
});

test('last text: confirmed wins, then the newest text and how far it got', () => {
  expect(lastText({ status: 'confirmed', sent_at: '2026-12-10T10:00:00Z', received_at: '2026-12-10T11:00:00Z' }, { status: 'delivered', created_at: '2026-12-11T10:00:00Z' })).toEqual({ label: 'Confirmed', at: '2026-12-10T11:00:00Z' });
  expect(lastText(null, { status: 'delivered', created_at: '2026-12-11T10:00:00Z', status_at: '2026-12-11T10:00:05Z' })).toEqual({ label: 'Delivered', at: '2026-12-11T10:00:05Z' });
  expect(lastText({ status: 'sent', sent_at: '2026-12-11T10:00:00Z' }, null)).toEqual({ label: 'Sent', at: '2026-12-11T10:00:00Z' });
  expect(lastText(null, { status: 'failed', created_at: '2026-12-11T10:00:00Z' })?.label).toBe('Failed');
  expect(lastText(null, null)).toBe(null);
});

test('hours so far add the running stay', () => {
  const now = Date.parse('2026-12-12T15:00:00Z');
  expect(hoursSoFar([{ in_at: '2026-12-12T12:00:00Z', out_at: '2026-12-12T13:00:00Z', hours: 1 }, { in_at: '2026-12-12T14:00:00Z', out_at: null }], now)).toBe(2);
});

test('agency workers count under Onboarding incomplete only when their photo is missing', () => {
  // useSiteRoster gives agency rows onboardingDone = false only for a missing photo, otherwise null, pending or not.
  const agencyPendingWithPhoto = { ...base, pending: true, status: 'pending', onboardingDone: null };
  const agencyNoPhoto = { ...base, onboardingDone: false };
  expect(matchesRosterFilter(agencyPendingWithPhoto, 'onboarding')).toBe(false);
  expect(matchesRosterFilter(agencyNoPhoto, 'onboarding')).toBe(true);
});
