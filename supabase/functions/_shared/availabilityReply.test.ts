import { assertEquals } from 'jsr:@std/assert@1';
import { availabilityConfirmation, parseAvailabilityReply } from './availabilityReply.ts';

Deno.test('exact answers map to 1/2/3', () => {
  for (const k of ['1', ' 1 ', 'uno', 'YES', 'Available', 'sí', 'Si.']) assertEquals(parseAvailabilityReply(k)?.choice, 1);
  for (const k of ['2', 'dos', 'DOS!']) assertEquals(parseAvailabilityReply(k)?.choice, 2);
  for (const k of ['3', 'tres', 'No', 'no.']) assertEquals(parseAvailabilityReply(k)?.choice, 3);
});
Deno.test('anything else is left to normal messaging', () => {
  for (const k of ['', '4', '11', 'yes please', 'no problem', 'I am available monday', 'STOP', '1 or 2', 'JOBS', null]) assertEquals(parseAvailabilityReply(k), null);
});
Deno.test('spanish answers get a spanish confirmation', () => {
  assertEquals(availabilityConfirmation(parseAvailabilityReply('dos')!).includes('2 semanas'), true);
  assertEquals(availabilityConfirmation(parseAvailabilityReply('2')!).includes('2 weeks'), true);
});
