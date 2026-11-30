import { expect, it } from 'bun:test';
import { hireMatchesFrom } from './hireMatch';
const m = (over) => ({ entity_type: 'personnel', entity_id: 'p1', full_name: 'Juan G', ref_number: '1001', email: null, phone: null, created_at: '', reasons: [], ...over });
it('offers personnel with the same phone or email', () => expect(hireMatchesFrom([m({ entity_id: 'a', reasons: ['same_phone'] }), m({ entity_id: 'b', reasons: ['same_email'] })]).map((x) => x.entity_id)).toEqual(['a', 'b']));
it('ignores name-only similarity and applicant rows', () => expect(hireMatchesFrom([m({ reasons: ['similar_name'] }), m({ entity_type: 'applicant', reasons: ['same_phone'] })])).toEqual([]));
