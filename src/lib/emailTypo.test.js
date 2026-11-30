import { it, expect } from 'bun:test';
import { suggestEmailFix } from './emailTypo';
it('fixes common provider typos', () => {
  for (const [i, o] of [['ana@gmail.co','ana@gmail.com'],['ana@gnail.com','ana@gmail.com'],['ana@gmial.com','ana@gmail.com'],['ana@yaho.com','ana@yahoo.com'],['ana@hotmal.com','ana@hotmail.com'],['ana@outlok.com','ana@outlook.com'],['ana@icloud.co','ana@icloud.com']]) expect(suggestEmailFix(i)).toBe(o);
});
it('leaves correct and unrelated domains alone', () => {
  for (const e of ['ana@gmail.com','ana@me.com','ana@mail.com','ana@fairfieldrg.com','ana','']) expect(suggestEmailFix(e)).toBeNull();
});
