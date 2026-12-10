import { test, expect } from 'bun:test';
import { appliedTo, scoreBand, positionScore, topForPosition, matchesTriage, isStale, fillMergeTags, STALE_CLEANUP_DEFAULT_MESSAGE } from './applicationScore';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();
const app = (over = {}) => ({ status: 'submitted', score: 60, created_at: daysAgo(1), score_breakdown: {
  components: [{ key: 'skill', label: 'Skill match', points: 12, max: 25, reason: '' }],
  skill_by_position: { 'General Labor': { points: 12, reason: '' }, 'Forklift Operators (Telehandler)': { points: 22, reason: '' } },
  distance_miles: 30, worked_for_us: false, flags: [] }, ...over });

test('score bands: 70+ green, 40-69 amber, under 40 gray', () => {
  expect(scoreBand(70)).toBe('high'); expect(scoreBand(100)).toBe('high');
  expect(scoreBand(69)).toBe('mid'); expect(scoreBand(40)).toBe('mid');
  expect(scoreBand(39)).toBe('low'); expect(scoreBand(0)).toBe('low');
});

test('position score swaps in that position\'s skill points', () => {
  expect(positionScore(app(), 'forklift operators (telehandler)')).toBe(70);
  expect(positionScore(app(), 'General Labor')).toBe(60);
  expect(positionScore(app(), 'Unknown role')).toBe(60);
});

test('do-not-rehire applicants score 0 and never reach a Top 10', () => {
  const dnr = app({ score: 0, score_breakdown: { ...app().score_breakdown, flags: [{ key: 'do_not_rehire', label: 'Do not rehire' }] } });
  expect(positionScore(dnr, 'General Labor')).toBe(0);
  expect(topForPosition([dnr, app()], 'General Labor')).toHaveLength(1);
});

test('Top 10 lists only pending applicants, best match first, capped at 10', () => {
  const many = Array.from({ length: 14 }, (_, i) => app({ score: 30 + i }));
  const top = topForPosition([...many, app({ status: 'approved', score: 99 }), app({ status: 'rejected', score: 98 })], 'General Labor');
  expect(top).toHaveLength(10);
  expect(top[0].score).toBe(43);
  expect(top.every((a) => a.status === 'submitted')).toBe(true);
});

test('filter chips: high score, near site within 50 mi, worked for us, pending over 7 days', () => {
  expect(matchesTriage(app({ score: 70 }), 'high', NOW)).toBe(true);
  expect(matchesTriage(app({ score: 69 }), 'high', NOW)).toBe(false);
  expect(matchesTriage(app(), 'near', NOW)).toBe(true);
  expect(matchesTriage(app({ score_breakdown: { distance_miles: 51 } }), 'near', NOW)).toBe(false);
  expect(matchesTriage(app({ score_breakdown: { distance_miles: null } }), 'near', NOW)).toBe(false);
  expect(matchesTriage(app({ score_breakdown: { worked_for_us: true } }), 'worked', NOW)).toBe(true);
  expect(matchesTriage(app({ created_at: daysAgo(8) }), 'waiting', NOW)).toBe(true);
  expect(matchesTriage(app({ created_at: daysAgo(6) }), 'waiting', NOW)).toBe(false);
  expect(matchesTriage(app({ created_at: daysAgo(30), status: 'approved' }), 'waiting', NOW)).toBe(false);
});

test('stale means pending and older than 14 days', () => {
  expect(isStale(app({ created_at: daysAgo(15) }), NOW)).toBe(true);
  expect(isStale(app({ created_at: daysAgo(13) }), NOW)).toBe(false);
  expect(isStale(app({ created_at: daysAgo(40), status: 'rejected' }), NOW)).toBe(false);
});

test('cleanup message fills the project name', () => {
  expect(fillMergeTags(STALE_CLEANUP_DEFAULT_MESSAGE, { project_name: 'Garner Camp' })).toBe(
    "Thanks for applying to Garner Camp. This crew is full, but we'll keep you on file and text you about the next job. Reply STOP to opt out.");
});

test('shortlists use the chosen position: position_id first, label as fallback', () => {
  const welder = { id: 'p-weld', position_label: 'Welder' };
  const cook = { id: 'p-cook', position_label: 'Cook' };
  const byId = { status: 'submitted', score: 50, created_at: '2026-12-01T00:00:00Z', position_id: 'p-cook', answers: { position_applying_for: 'Welder' } };
  const byLabel = { status: 'submitted', score: 40, created_at: '2026-12-01T00:00:00Z', answers: { position_applying_for: ' welder ' } };
  const noChoice = { status: 'submitted', score: 30, created_at: '2026-12-01T00:00:00Z', answers: {} };
  expect(appliedTo(byId, cook)).toBe('this');
  expect(appliedTo(byId, welder)).toBe('other'); // the id wins over a stale label
  expect(appliedTo(byLabel, welder)).toBe('this');
  expect(appliedTo(noChoice, welder)).toBe('none');
  expect(topForPosition([byId, byLabel, noChoice], welder)).toEqual([byLabel, noChoice]);
  expect(topForPosition([byId, byLabel, noChoice], cook)).toEqual([byId, noChoice]);
});
