import {it,expect} from 'bun:test';
import {termsState,readyForProposals,positionProblem,forbiddenKeysIn,clock12,requirementKey} from './agencyTaskOrder';

it('signing is tracked per version but does not block proposals; a draft or closed order does',()=>{
 const docs=[{key:'coi',label:'COI',on_file:true}];
 expect(termsState({status:'draft',current_version:0,accepted_version:null})).toBe('draft');
 expect(termsState({status:'issued',current_version:1,accepted_version:null})).toBe('awaiting');
 expect(termsState({status:'accepted',current_version:1,accepted_version:1})).toBe('accepted');
 // a new version needs a new acceptance
 expect(termsState({status:'issued',current_version:2,accepted_version:1})).toBe('awaiting');
 // edited after issue: the agency still has the old version
 expect(termsState({status:'accepted',current_version:1,accepted_version:1,changed_since_issue:true})).toBe('changed');
 expect(readyForProposals('accepted',docs)).toBe(true);
 expect(readyForProposals('awaiting',docs)).toBe(true);
 expect(readyForProposals('changed',docs)).toBe(true);
 expect(readyForProposals('draft',docs)).toBe(false);
 expect(readyForProposals('closed',docs)).toBe(false);
});
it('required company documents must all be on file before proposals',()=>{
 expect(readyForProposals('accepted',[{key:'coi',label:'COI',on_file:true},{key:'w9',label:'W-9',on_file:false}])).toBe(false);
});
it('positions need a name, a headcount of at least 1, a rate and an OT multiplier from 1 to 3',()=>{
 const ok={label:'General Labor',headcount:10,agency_rate:28,ot_multiplier:1.5};
 expect(positionProblem([ok])).toBeNull();
 expect(positionProblem([])).not.toBeNull();
 expect(positionProblem([{...ok,headcount:0}])).not.toBeNull();
 expect(positionProblem([{...ok,agency_rate:-1}])).not.toBeNull();
 expect(positionProblem([{...ok,ot_multiplier:4}])).not.toBeNull();
 expect(positionProblem([ok,{...ok,label:'general labor '}])).toContain('twice');
});
it('customer rates, bracket links and personal numbers are detected anywhere in a portal answer',()=>{
 expect(forbiddenKeysIn({terms:{positions:[{label:'A',agency_rate:28,ot_multiplier:1.5}]}})).toEqual([]);
 expect(forbiddenKeysIn({terms:{positions:[{label:'A',agency_rate:28,bill_rate:60,rate_bracket_id:'x'}]},people:[{ssn:'1'}]})).toEqual(['bill_rate','rate_bracket_id','ssn']);
});
it('times read as 12-hour and typed requirements get a stable key',()=>{
 expect(clock12('07:00')).toBe('7:00 AM');expect(clock12('19:00')).toBe('7:00 PM');expect(clock12('00:30')).toBe('12:30 AM');
 expect(requirementKey('OSHA 10 card')).toBe('osha_10_card');
});
