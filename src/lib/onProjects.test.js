import { it, expect } from 'bun:test';
import { groupActiveAssignments, companyPatch } from './onProjects';

const open = { id: 'p1', name: 'Flood', status: 'active', stage: 'active' };
const done = { id: 'p2', name: 'Old', status: 'completed', stage: 'complete' };

it('lists a person under each open project with its locations, skipping closed projects and sites', () => {
  const out = groupActiveAssignments(
    [{ id: 'a1', personnel_id: 'x', project_id: 'p1', projects: open }, { id: 'a2', personnel_id: 'x', project_id: 'p2', projects: done }],
    [
      { id: 'l1', personnel_id: 'x', location_id: 's1', project_locations: { id: 's1', name: 'Garner', status: 'active', project_id: 'p1', projects: open } },
      { id: 'l2', personnel_id: 'x', location_id: 's2', project_locations: { id: 's2', name: 'Shut', status: 'closed', project_id: 'p1', projects: open } },
      { id: 'l3', personnel_id: 'y', location_id: 's1', project_locations: { id: 's1', name: 'Garner', status: 'active', project_id: 'p1', projects: open } },
    ],
  );
  expect(out.x).toEqual([{ project_id: 'p1', project_name: 'Flood', assignment_id: 'a1', locations: [{ id: 's1', name: 'Garner', assignment_id: 'l1' }] }]);
  expect(out.y[0].assignment_id).toBeNull();
  expect(out.y[0].locations).toHaveLength(1);
});
it('a person only on a closed project is not on projects', () => {
  expect(groupActiveAssignments([{ id: 'a2', personnel_id: 'z', project_id: 'p2', projects: done }], []).z).toBeUndefined();
});
it('company choice writes one employer and clears the others', () => {
  expect(companyPatch('frg', '', { employer_customer_id: 'c', non_billable: true })).toEqual({ employer_customer_id: null, vendor_id: null, non_billable: false });
  expect(companyPatch('agency', 'v', { non_billable: true })).toEqual({ employer_customer_id: null, vendor_id: 'v', non_billable: true });
  expect(companyPatch('customer', 'c', { non_billable: false })).toEqual({ employer_customer_id: 'c', vendor_id: null, non_billable: true });
});
