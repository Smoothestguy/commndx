import {test,expect} from 'bun:test';
import {choicesFrom,needsSiteChoice,openSlots,placementMessage,siteQuestions,PROJECT_ONLY} from './approvalPlacement';
import {rosterGroups,UNASSIGNED_POSITION} from './rosterGroups';

const sites=[{id:'s1',name:'West Palm Beach'},{id:'s2',name:'Tampa'}];
const opt=(o)=>({application_id:'a1',name:'Ann Lee',request_id:'r1',request_title:'Crew',project_id:'p1',project_name:'Storm',location_id:null,location_name:null,sites,...o});

test('staff are asked "Which site?" only when the request has no site and the project has more than one active site',()=>{
  expect(needsSiteChoice(opt({}))).toBe(true);
  expect(needsSiteChoice(opt({location_id:'s1'}))).toBe(false);
  expect(needsSiteChoice(opt({sites:[sites[0]]}))).toBe(false);
  expect(needsSiteChoice(opt({sites:[]}))).toBe(false);
});
test('bulk approve asks once per posting, not once per person',()=>{
  const q=siteQuestions([opt({}),opt({application_id:'a2',name:'Bo Ray'}),opt({application_id:'a3',request_id:'r2',location_id:'s2'})]);
  expect(q).toHaveLength(1);
  expect(q[0].people).toEqual(['Ann Lee','Bo Ray']);
});
test('the answer becomes a site or "Project roster only"; linked and single-site postings are left to the server',()=>{
  const options=[opt({}),opt({application_id:'a2',request_id:'r2'}),opt({application_id:'a3',request_id:'r3',location_id:'s2'})];
  const c=choicesFrom(options,{r1:'s1',r2:PROJECT_ONLY});
  expect(c.a1).toEqual({location_id:'s1',project_only:false});
  expect(c.a2).toEqual({location_id:null,project_only:true});
  expect(c.a3).toEqual({location_id:null,project_only:false});
});
test('open slots are needed minus active minus pending, never negative',()=>{
  expect(openSlots({'General Labor':{needed:50,assigned:10,pending:5},Forklift:{needed:3,assigned:3,pending:1},Flagger:{needed:2,assigned:0}})).toEqual([{label:'General Labor',open:35},{label:'Flagger',open:2}]);
});
test('a pending placement says so, and a full site warns',()=>{
  expect(placementMessage({ok:true,site_status:'pending',location_name:'West Palm Beach'})).toEqual({text:'On the West Palm Beach roster — pending onboarding',warn:false});
  expect(placementMessage({ok:true,site_status:'full',location_name:'Tampa',role_label:'Forklift'}).warn).toBe(true);
  expect(placementMessage({ok:true,site_status:null,project_added:true,project_name:'Storm'}).text).toBe('Added to the Storm roster');
  expect(placementMessage({ok:false,reason:'no_project'})).toBe(null);
});
test('roster groups show empty required positions and never count pending people as filled',()=>{
  const g=rosterGroups({'General Labor':{needed:50},Forklift:{needed:3}},[{role_label:'Forklift'},{role_label:null}],[{role_label:'General Labor'},{role_label:'General Labor'}]);
  const by=Object.fromEntries(g.map(x=>[x.label,x]));
  expect([by['General Labor'].filled,by['General Labor'].needed,by['General Labor'].pending]).toEqual([0,50,2]);
  expect([by.Forklift.filled,by.Forklift.needed]).toEqual([1,3]);
  expect(by[UNASSIGNED_POSITION].filled).toBe(1);
  expect(g.at(-1).label).toBe(UNASSIGNED_POSITION);
});
