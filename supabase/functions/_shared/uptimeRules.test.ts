import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { INITIAL, nextUptime, uptimeMessage, type UptimeState } from './uptimeRules.ts';

const at = (min: number) => new Date(Date.UTC(2026, 11, 11, 3, min)).toISOString();
function run(results: boolean[], start: UptimeState = INITIAL, step = 2) {
  let state = start; const kinds: string[] = [];
  results.forEach((ok, i) => { const r = nextUptime(state, ok, 'the site did not answer', at(i * step)); state = r.state; kinds.push(r.actions.map((a) => a.kind).join('+') || 'none'); });
  return { state, kinds };
}

Deno.test('one miss alone never alerts', () => {
  assertEquals(run([true, false, true]).kinds, ['none', 'none', 'none']);
});
Deno.test('two misses in a row alert once; more misses stay quiet', () => {
  assertEquals(run([true, false, false, false, false]).kinds, ['none', 'none', 'alert', 'none', 'none']);
});
Deno.test('recovery sends exactly one back-up message', () => {
  const r = run([false, false, false, true, true]);
  assertEquals(r.kinds, ['none', 'alert', 'none', 'recovered', 'none']);
  assertEquals(r.state.status, 'up'); assertEquals(r.state.alerted, false);
});
Deno.test('a second outage alerts again', () => {
  assertEquals(run([false, false, true, false, false, true]).kinds, ['none', 'alert', 'recovered', 'none', 'alert', 'recovered']);
});
Deno.test('checks that stopped for a while are reported once when they resume', () => {
  const r = nextUptime({ ...INITIAL, last_check_at: at(0), last_ok_at: at(0) }, true, '', at(50));
  assertEquals(r.actions.map((a) => a.kind), ['gap']);
  assertEquals(nextUptime(r.state, true, '', at(52)).actions, []);
});
Deno.test('messages say what happened and never repeat a link or a secret', () => {
  const alert = nextUptime({ ...INITIAL, misses: 1, first_miss_at: at(0) }, false, 'the database did not answer', at(2)).actions[0];
  const text = uptimeMessage(alert)!.text;
  assertEquals(text.includes('the database did not answer'), true);
  assertEquals(/https?:/.test(text), false);
});
