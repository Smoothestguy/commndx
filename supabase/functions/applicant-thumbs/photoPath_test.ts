import { assertEquals } from 'jsr:@std/assert';
import { photoPath } from './photoPath.ts';

Deno.test('only photos in the applicants bucket are served', () => {
  const base = 'https://x.supabase.co/storage/v1/object';
  assertEquals(photoPath(`${base}/sign/application-files/profile-photos/a%20b.jpg?token=1`), 'profile-photos/a b.jpg');
  assertEquals(photoPath(`${base}/public/application-files/profile-photos/a.jpg`), 'profile-photos/a.jpg');
  assertEquals(photoPath(`${base}/public/personnel-documents/ssn.jpg`), null);
  assertEquals(photoPath('profile-photos/a.jpg'), 'profile-photos/a.jpg');
  assertEquals(photoPath('https://example.com/a.jpg'), null);
  assertEquals(photoPath('../secrets/a.jpg'), null);
  assertEquals(photoPath(null), null);
});
