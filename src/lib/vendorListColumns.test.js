import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

test('the vendors list never downloads bank numbers, signature images or the sign-up token', () => {
  const src = readFileSync(new URL('../integrations/supabase/hooks/useVendors.ts', import.meta.url), 'utf8');
  const cols = src.match(/VENDOR_LIST_COLUMNS = "([^"]+)"/)[1].split(',');
  for (const c of ['bank_routing_number', 'bank_account_number', 'w9_signature', 'vendor_agreement_signature', 'signup_token']) expect(cols).not.toContain(c);
  expect(cols).toContain('name');
  expect(src).toContain('.select(VENDOR_LIST_COLUMNS)');
});
