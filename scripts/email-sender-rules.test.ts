import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (name: string) => readFileSync(`supabase/functions/${name}/index.ts`, 'utf8');
for (const name of ['send-co-approval', 'process-co-signature', 'application-watchdog']) {
  test(`${name} uses the verified operations sender`, () => {
    const code = source(name);
    const senders = [...code.matchAll(/from: "([^"]+)"/g)].map(m => m[1]);
    assert.ok(senders.length > 0);
    for (const sender of senders) assert.equal(sender, 'Fairfield Response Group <admin@fairfieldrg.com>');
  });
}
// The welcome email's sender lives in the shared email definitions (moved from careers to admin, Dec 2026).
test('onboarding confirmation uses its verified sender from the shared email definitions', () => {
  const code = source('send-onboarding-confirmation-email');
  assert.equal(code.match(/from: "([^"]+)"/), null, 'the function must not carry its own sender');
  const key = code.match(/sendTemplateEmail\(db, '([a-z_]+)'/)?.[1];
  assert.equal(key, 'onboarding_complete');
  const shared = readFileSync('supabase/functions/_shared/emailTemplates.ts', 'utf8');
  const company = shared.match(/export const COMPANY = '([^']+)'/)?.[1];
  const name = shared.match(new RegExp(`\\n  ${key}: \\{[\\s\\S]{0,400}?\\n\\s*sender: '([a-z]+)'`))?.[1];
  assert.ok(name, 'the template names a sender');
  const from = shared.match(new RegExp(`\\n  ${name}: \\{ from: \`([^\`]+)\``))?.[1]?.replace('${COMPANY}', company ?? '');
  assert.equal(from, 'Fairfield Response Group <admin@fairfieldrg.com>');
});
