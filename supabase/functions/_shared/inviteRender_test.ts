import { assertEquals } from 'jsr:@std/assert@1';
import { bindingProblem, buildInviteText, langFor, type LinkRow, type SendRow } from './inviteRender.ts';
import { DEFAULT_INVITE } from './inviteMessage.ts';

const row = (o: Partial<SendRow> = {}): SendRow => ({
  key: 'w:11111111-1111-1111-1111-111111111111', kind: 'worker', personnel_id: '11111111-1111-1111-1111-111111111111', applicant_id: null,
  full_name: 'Ana Ruiz', first_name: 'Ana', phone: '5550100001', lang: 'en', on_bench: false, miles: 8.3, has_consent: true, hidden_reason: null,
  msg_position_id: 'p1', msg_position_label: 'General Labor', msg_pay: 20, ...o,
});
const meta = { title: 'West Palm Beach Traffic Barriers', project_name: 'November FL Flood', location: 'West Palm Beach Florida', project_city: 'Florida', project_state: null, own_coordinates: true };
const t = { en: DEFAULT_INVITE.en, es: DEFAULT_INVITE.es };

Deno.test('each text is written from that person\'s own row and language', () => {
  const en = buildInviteText(row(), meta, t, 'fairfieldrg.com/i/AAAAAAAA');
  assertEquals(en.text, 'Hi Ana, new Fairfield work in West Palm Beach, FL: General Labor, $20/hr. 8 mi from you. Tap to apply: fairfieldrg.com/i/AAAAAAAA Reply STOP to opt out');
  assertEquals([en.lang, en.segments], ['en', 1]);
  const es = buildInviteText(row({ first_name: 'Luis', lang: 'es', miles: 120 }), meta, t, 'fairfieldrg.com/i/BBBBBBBB');
  assertEquals(es.text, 'Hola Luis, Fairfield tiene trabajo en West Palm Beach, FL: General Labor, $20/hr. Aplica: fairfieldrg.com/i/BBBBBBBB Responde STOP para salir');
  assertEquals([es.lang, es.segments], ['es', 1]);
});

Deno.test('the posting title is never used as the position; pay only with a position; distance only with the job\'s own map point', () => {
  const none = buildInviteText(row({ msg_position_label: null, msg_pay: 20 }), { ...meta, own_coordinates: false }, t, 'fairfieldrg.com/i/AAAAAAAA');
  assertEquals(none.text, 'Hi Ana, new Fairfield work in West Palm Beach, FL: several positions. Tap to apply: fairfieldrg.com/i/AAAAAAAA Reply STOP to opt out');
  assertEquals(none.text.includes('Traffic Barriers'), false);
});

Deno.test('Spanish people get English when no Spanish text exists, never a mix', () => {
  assertEquals(langFor({ lang: 'es' }, { en: 'x', es: '' }), 'en');
  assertEquals(langFor({ lang: 'es' }, { en: 'x', es: 'y' }), 'es');
  assertEquals(langFor({ lang: 'en' }, { en: 'x', es: 'y' }), 'en');
});

Deno.test('a text is stopped unless link, person, phone, posting, batch and language all match', () => {
  const r = row();
  const link: LinkRow = { id: 'l1', recipient_key: r.key, phone: '5550100001', code_hash: 'h', language: 'en', job_posting_id: 'post', batch_id: 'b' };
  const ok = { link, row: r, currentPhone: '5550100001', to: '+15550100001', text: 'Hi Ana fairfieldrg.com/i/AAAAAAAA', code: 'AAAAAAAA', codeHash: 'h', postingId: 'post', batchId: 'b', lang: 'en' as const };
  assertEquals(bindingProblem(ok), null);
  assertEquals(bindingProblem({ ...ok, link: null }), 'link_missing');
  assertEquals(bindingProblem({ ...ok, link: { ...link, recipient_key: 'w:22222222-2222-2222-2222-222222222222' } }), 'recipient_mismatch');
  assertEquals(bindingProblem({ ...ok, link: { ...link, phone: '5550100002' } }), 'phone_mismatch');
  assertEquals(bindingProblem({ ...ok, currentPhone: '5550100009' }), 'phone_changed');
  assertEquals(bindingProblem({ ...ok, to: '+15550100002' }), 'destination_mismatch');
  assertEquals(bindingProblem({ ...ok, codeHash: 'other' }), 'code_mismatch');
  assertEquals(bindingProblem({ ...ok, batchId: 'b2' }), 'batch_mismatch');
  assertEquals(bindingProblem({ ...ok, lang: 'es' as const }), 'language_mismatch');
  assertEquals(bindingProblem({ ...ok, text: 'Hi Ana fairfieldrg.com/i/CCCCCCCC' }), 'link_not_in_text');
  assertEquals(bindingProblem({ ...ok, text: 'fairfieldrg.com/i/AAAAAAAA and fairfieldrg.com/i/AAAAAAAA' }), 'link_not_in_text');
});
