import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { storageObject } from './storage.ts';

Deno.test('only our photo buckets resolve to a deletable file', () => {
  assertEquals(storageObject('https://x.supabase.co/storage/v1/object/public/application-files/profile-photos/a%20b.jpg'), { bucket: 'application-files', path: 'profile-photos/a b.jpg' });
  assertEquals(storageObject('https://x.supabase.co/storage/v1/object/sign/application-files/profile-photos/a.jpg?token=t'), { bucket: 'application-files', path: 'profile-photos/a.jpg' });
  assertEquals(storageObject('https://x.supabase.co/storage/v1/object/public/personnel-documents/w9.pdf'), null);
  assertEquals(storageObject('https://ui-avatars.com/api/?name=A'), null);
  assertEquals(storageObject('https://x.supabase.co/storage/v1/object/public/application-files/../secret'), null);
});
