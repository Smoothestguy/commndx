import { assertEquals } from 'jsr:@std/assert@1';
import { imageKind } from './agencyBrand.ts';

Deno.test('agency logo: only PNG, JPEG and WebP are accepted, judged from the file itself', () => {
  assertEquals(imageKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.mime, 'image/png');
  assertEquals(imageKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.mime, 'image/jpeg');
  assertEquals(imageKind(new TextEncoder().encode('RIFF0000WEBPVP8 '))?.mime, 'image/webp');
  assertEquals(imageKind(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')), null);
  assertEquals(imageKind(new TextEncoder().encode('GIF89a..........')), null);
});
