import { assertEquals } from 'jsr:@std/assert@1';
import { commuteApplies, employerHandlesOnboarding, gateFrom, recruitingAllowed } from './recruitingGate.ts';

Deno.test('recruiting messages go only to our contract labor and applicants', () => {
  assertEquals(recruitingAllowed('contract'), true);
  assertEquals(recruitingAllowed(null), true); // an applicant with no worker record
  assertEquals(recruitingAllowed('agency'), false);
  assertEquals(recruitingAllowed('customer'), false);
  assertEquals(recruitingAllowed('office'), false);
});

Deno.test('agency and customer personnel are onboarded by their employer; commute logging is for contract labor only', () => {
  assertEquals([employerHandlesOnboarding('agency'), employerHandlesOnboarding('customer'), employerHandlesOnboarding('contract'), employerHandlesOnboarding('office')], [true, true, false, false]);
  assertEquals([commuteApplies('contract'), commuteApplies('agency'), commuteApplies('customer'), commuteApplies('office')], [true, false, false, false]);
});

Deno.test('a blocked phone, email, worker or applicant stops the send however the number is written', () => {
  const g = gateFrom({ phones: ['5550100123'], emails: ['pat@agency.test'], personnel: ['p1'], applicants: ['a1'] });
  assertEquals(g.phone('+1 (555) 010-0123'), true);
  assertEquals(g.phone('5550100999'), false);
  assertEquals(g.email(' Pat@Agency.test '), true);
  assertEquals(g.blocks({ applicantId: 'a1' }), true);
  assertEquals(g.blocks({ personnelId: 'p2', phone: '5550100999', email: 'x@y.z' }), false);
  assertEquals(gateFrom(null).blocks({ phone: '5550100123' }), false);
});
