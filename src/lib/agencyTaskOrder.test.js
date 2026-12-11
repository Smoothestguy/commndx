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
 expect(readyForProposals('awaiting',docs)).toBe(false);
 expect(readyForProposals('changed',docs)).toBe(false);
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
import {proposalLabel,proposalCounts,missingReqs,otLine} from './agencyTaskOrder';
it('overtime is weekly over 40 unless the task order says otherwise',()=>{
 expect(otLine({})).toBe('Over 40 hours per week, per person');
 expect(otLine({ot_basis:'weekly',ot_after_hours:40})).toBe('Over 40 hours per week, per person');
 expect(otLine({ot_basis:'daily',ot_after_hours:10})).toBe('Over 10 hours per day, per person');
 expect(otLine({ot_basis:'none'})).toBe('No overtime: every hour at the regular rate');
});
it('an approved worker is pending until requirements are met, then active; a decline reads only "Not approved"',()=>{
 expect(proposalLabel('proposed',null)).toBe('Proposed');
 expect(proposalLabel('approved','pending')).toBe('Approved, pending requirements');
 expect(proposalLabel('approved','active')).toBe('Approved, active on the roster');
 expect(proposalLabel('approved','active',true)).toBe('Approved, active on the roster · unassign requested');
 expect(proposalLabel('not_approved',null)).toBe('Not approved');
 expect(missingReqs([{key:'gov_id',label:'ID',how:'profile'},{key:'ppe',label:'PPE',how:null}]).map(r=>r.key)).toEqual(['ppe']);
});
it('site counts: proposed, approved and active per task order',()=>{
 expect(proposalCounts([
  {task_order_id:'a',status:'proposed',roster:null},{task_order_id:'a',status:'approved',roster:'pending'},{task_order_id:'a',status:'approved',roster:'active'},
  {task_order_id:'a',status:'not_approved',roster:null},{task_order_id:'b',status:'unassigned',roster:null}])).toEqual({a:{proposed:1,approved:2,active:1},b:{proposed:0,approved:0,active:0}});
});
import {mondayOf,addDays,weekDays,invoiceBlock} from './agencyTaskOrder';
it('agency weeks run Monday to Sunday',()=>{
 expect(mondayOf('2026-12-11')).toBe('2026-12-07'); // Friday
 expect(mondayOf('2026-12-07')).toBe('2026-12-07');
 expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // Sunday closes the week
 expect(addDays('2026-12-28',7)).toBe('2027-01-04');
 expect(weekDays('2026-12-07')).toEqual(['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-12','2026-12-13']);
});
it('one invoice per week per task order, only from approved hours after the week ends, by the agency admin',()=>{
 const w={week_over:true,pending_hours:0,total:1200,can_invoice:true,invoice:null};
 expect(invoiceBlock(w)).toBe(null);
 expect(invoiceBlock({...w,week_over:false})).toBe('The week is not over yet.');
 expect(invoiceBlock({...w,pending_hours:8})).toBe('Fairfield Response Group is still approving 8 hours for this week.');
 expect(invoiceBlock({...w,total:0})).toBe('There are no approved hours to invoice for this week.');
 expect(invoiceBlock({...w,can_invoice:false})).toBe('Only your agency admin can submit the invoice.');
 expect(invoiceBlock({...w,invoice:{status:'submitted'}})).toContain('reviewing');
 expect(invoiceBlock({...w,invoice:{status:'approved'}})).toContain('approved');
 expect(invoiceBlock({...w,invoice:{status:'declined'}})).toBe(null); // a declined invoice can be sent again
});
