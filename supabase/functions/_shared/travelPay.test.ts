import { assertEquals } from 'jsr:@std/assert@1';
import { eligible, homeEstimate, payableMinutes, payAmount, resolveRule, returnAllowed, travelRate, tripFlags, tripMinutes, type Rule } from './travelPay.ts';

const company: Rule = { scope: 'company', enabled: true, threshold_minutes: 60, pay_basis: 'over_threshold', rate_source: 'own', daily_cap_hours: 2 };
const H = 3600_000, t0 = Date.parse('2026-12-14T11:00:00Z');

Deno.test('travel pay is off until a rule is switched on; site override beats project beats company', () => {
  assertEquals(resolveRule([], { locationId: 'L' }), null);
  assertEquals(resolveRule([{ ...company, enabled: false }], { locationId: 'L' }), null);
  assertEquals(resolveRule([company], { locationId: 'L', projectId: 'P' })?.scope, 'company');
  const proj: Rule = { ...company, scope: 'project', project_id: 'P', threshold_minutes: 45 };
  assertEquals(resolveRule([company, proj], { locationId: 'L', projectId: 'P' })?.threshold_minutes, 45);
  assertEquals(resolveRule([company, proj, { ...company, scope: 'location', location_id: 'L', enabled: false }], { locationId: 'L', projectId: 'P' }), null);
});

Deno.test('a trip is a Travel line for staff only when the one-way estimate from home is over the threshold', () => {
  assertEquals(eligible(company, 61), true);
  assertEquals(eligible(company, 60), false);
  assertEquals(eligible(company, null), false);
  assertEquals(eligible(null, 200), false);
  assertEquals(homeEstimate(null, { lat: 29.7, lng: -95.4 }), null);
  // about 100 straight-line miles -> x1.3 at 45 mph is roughly 173 minutes
  const est = homeEstimate({ lat: 29.7604, lng: -95.3698 }, { lat: 31.2, lng: -95.3698 })!;
  assertEquals(est > 165 && est < 180, true);
});

Deno.test('pay basis: minutes over the threshold or the full time, then the daily cap across both directions', () => {
  assertEquals(payableMinutes({ approvedMin: 90, rule: company, alreadyPayableToday: 0 }), 30);
  assertEquals(payableMinutes({ approvedMin: 50, rule: company, alreadyPayableToday: 0 }), 0);
  assertEquals(payableMinutes({ approvedMin: 90, rule: { ...company, pay_basis: 'full' }, alreadyPayableToday: 0 }), 90);
  assertEquals(payableMinutes({ approvedMin: 90, rule: { ...company, pay_basis: 'full' }, alreadyPayableToday: 90 }), 30); // 2 h cap
  assertEquals(payableMinutes({ approvedMin: 300, rule: { ...company, pay_basis: 'full', daily_cap_hours: null }, alreadyPayableToday: 0 }), 300);
});

Deno.test('rate: the person\'s own rate or the separate travel rate; no rate means nothing to approve', () => {
  assertEquals(travelRate(company, { pay_rate: 22, hourly_rate: 30 }), 22);
  assertEquals(travelRate(company, { pay_rate: null, hourly_rate: 30 }), 30);
  assertEquals(travelRate({ rate_source: 'travel', travel_rate: 15 }, { pay_rate: 22 }), 15);
  assertEquals(travelRate({ rate_source: 'travel', travel_rate: null }, { pay_rate: 22 }), null);
  assertEquals(payAmount(30, 22), 11);
  assertEquals(payAmount(100, 17.5), 29.17);
});

Deno.test('a trip is flagged for review: over 1.5x the estimate, far from home, overlapping the clock, or no end', () => {
  const home = { lat: 29.76, lng: -95.37 }, site = { lat: 30.9, lng: -95.37 };
  const clean = { direction: 'to_work' as const, departedAt: t0, endedAt: t0 + 1.5 * H, estimateMin: 80, departed: home, ended: site, home, punches: [{ in: t0 + 1.6 * H, out: null }] };
  assertEquals(tripFlags(clean), []);
  assertEquals(tripFlags({ ...clean, endedAt: t0 + 2.1 * H, punches: [] }), ['over_estimate']);
  assertEquals(tripFlags({ ...clean, departed: { lat: 30.2, lng: -95.37 } }), ['far_from_home']);
  assertEquals(tripFlags({ ...clean, punches: [{ in: t0 + H, out: null }] }), ['overlaps_clock']);
  assertEquals(tripFlags({ ...clean, endedAt: null, autoClosed: true, ended: null, punches: [] }), ['no_end']);
  assertEquals(tripFlags({ ...clean, departed: null, punches: [] }), ['no_location']);
  // going home, the home-end point is where they said "I'm home"
  assertEquals(tripFlags({ ...clean, direction: 'from_work', departed: site, ended: { lat: 30.2, lng: -95.37 }, punches: [] }), ['far_from_home']);
  assertEquals(tripMinutes(t0, t0 + 1.5 * H), 90);
  assertEquals(tripMinutes(t0, null), null);
});

Deno.test('the trip home is offered once the commute question is answered, only to people who are clocked out, within 6 hours of clocking out', () => {
  const base = { on: true, clockedIn: false, lastOutAt: t0, arrivedAt: null, hasReturn: false };
  assertEquals(returnAllowed(base, t0 + H), true);
  assertEquals(returnAllowed({ ...base, on: false }, t0 + H), false);
  assertEquals(returnAllowed({ ...base, clockedIn: true }, t0 + H), false);
  assertEquals(returnAllowed({ ...base, hasReturn: true }, t0 + H), false);
  assertEquals(returnAllowed(base, t0 + 7 * H), false);
  assertEquals(returnAllowed({ ...base, lastOutAt: null }, t0 + H), false);
  // no punches at this site: only from 4 hours after today's arrival
  assertEquals(returnAllowed({ ...base, lastOutAt: null, arrivedAt: t0 }, t0 + H), false);
  assertEquals(returnAllowed({ ...base, lastOutAt: null, arrivedAt: t0 }, t0 + 5 * H), true);
});
