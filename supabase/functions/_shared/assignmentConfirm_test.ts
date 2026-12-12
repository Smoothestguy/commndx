import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { gearPatch, missingDetails, cleanGear, confirmStatus, confirmationExpiry, shiftOptions } from './assignmentConfirm.ts';

Deno.test('one shift unless a night start is set', () => {
  assertEquals(shiftOptions({}, {}).map((s) => s.key), ['day']);
  assertEquals(shiftOptions({ night_shift_start: '19:00:00' }, { day_shift_start: '07:00:00' }), [
    { key: 'day', start: '07:00', end: '19:00' }, { key: 'night', start: '19:00', end: '07:00' },
  ]);
});

Deno.test('link expires at assignment end, else 14 days after report, else 30 days', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  assertEquals(confirmationExpiry(now, { demobeDate: '2026-12-20' }), '2026-12-21T11:59:59.000Z');
  assertEquals(confirmationExpiry(now, { demobeDate: '2026-12-01', reportAt: '2026-12-11T13:00:00Z' }), '2026-12-25T13:00:00.000Z');
  assertEquals(confirmationExpiry(now, {}), '2027-01-09T12:00:00.000Z');
});

Deno.test('status order: declined beats confirmed beats opened', () => {
  assertEquals(confirmStatus({}), 'sent');
  assertEquals(confirmStatus({ opened_at: 'x' }), 'opened');
  assertEquals(confirmStatus({ opened_at: 'x', received_at: 'y' }), 'confirmed');
  assertEquals(confirmStatus({ received_at: 'y', declined_at: 'z' }), 'declined');
});

Deno.test('gear keeps only known sizes and items', () => {
  assertEquals(cleanGear({ shirt_size: 'xl', pants_waist: '34', pants_length: 32, boot_size: '10.5', own_ppe: ['vest', 'laptop', 'vest'] }),
    { shirt_size: 'XL', pants_waist: '34', pants_length: '32', boot_size: '10.5', own_ppe: ['vest'] });
  assertEquals(cleanGear({ shirt_size: 'huge', pants_waist: '900', boot_size: '10.3' }),
    { shirt_size: null, pants_waist: null, pants_length: null, boot_size: null, own_ppe: [] });
});

Deno.test('details save writes only what was answered; sizes on file are never blanked', () => {
  assertEquals(gearPatch({ pants_waist: '34' }), { pants_waist: '34' });
  assertEquals(gearPatch({ shirt_size: '', boot_size: 'abc', pants_length: '32' }), { pants_length: '32' });
  assertEquals(gearPatch({ own_ppe: ['vest', 'nope'] }), { own_ppe: ['vest'] });
  assertEquals(gearPatch({}), {});
});
Deno.test('details card asks only for what is missing', () => {
  assertEquals(missingDetails({ pants_waist: '34', pants_length: '32', emergency_name: 'Ana', emergency_phone: '5615550100' }), { waist: false, length: false, emergency: false });
  assertEquals(missingDetails({ pants_waist: '34', emergency_name: 'Ana', emergency_phone: '' }), { waist: false, length: true, emergency: true });
});
