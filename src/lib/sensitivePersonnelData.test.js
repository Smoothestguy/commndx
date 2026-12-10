import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { maskSsn, SENSITIVE_PERSONNEL_COLUMNS } from './sensitivePersonnelData';

test('personnel list never requests SSN, ITIN or bank numbers, plain or encrypted', () => {
  const src = readFileSync(new URL('../integrations/supabase/hooks/usePersonnel.ts', import.meta.url), 'utf8');
  const cols = src.match(/PERSONNEL_LIST_COLUMNS = "([^"]+)"/)[1].split(',');
  for (const c of SENSITIVE_PERSONNEL_COLUMNS) expect(cols).not.toContain(c);
  expect(cols).toContain('ssn_last_four');
  expect(cols).toContain('bank_account_last4');
});

test('SSN is masked to its last four digits', () => {
  expect(maskSsn('1234')).toBe('•••-••-1234');
  expect(maskSsn(null)).toBe('•••-••-••••');
});
