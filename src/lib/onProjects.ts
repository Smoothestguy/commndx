import { quickEmployer, type WorksFor } from './personnelEmployer';

type ProjectRef = { id: string; name: string | null; status?: string | null; stage?: string | null } | null | undefined;
export interface ActiveProjectRow { id: string; personnel_id: string; project_id: string; projects?: ProjectRef }
export interface ActiveLocationRow {
  id: string; personnel_id: string; location_id: string;
  project_locations?: { id: string; name: string | null; status?: string | null; project_id: string; projects?: ProjectRef } | null;
}
export interface PersonProject {
  project_id: string;
  project_name: string;
  /** Active project-level assignment row, when one exists. */
  assignment_id: string | null;
  locations: { id: string; name: string; assignment_id: string }[];
}

const projectClosed = (p: ProjectRef) => !p || p.status === 'completed' || p.stage === 'complete' || p.stage === 'canceled';
const locationClosed = (s?: string | null) => s === 'closed' || s === 'complete';

/** Group a person's active project and site assignments by project, skipping closed projects and sites. */
export function groupActiveAssignments(projectRows: ActiveProjectRow[], locationRows: ActiveLocationRow[]) {
  const out: Record<string, PersonProject[]> = {};
  const get = (personId: string, p: NonNullable<ProjectRef>) => {
    const list = (out[personId] ??= []);
    let e = list.find(x => x.project_id === p.id);
    if (!e) list.push(e = { project_id: p.id, project_name: p.name || 'Project', assignment_id: null, locations: [] });
    return e;
  };
  for (const r of projectRows) {
    if (projectClosed(r.projects)) continue;
    const e = get(r.personnel_id, r.projects!);
    e.assignment_id ??= r.id;
  }
  for (const r of locationRows) {
    const loc = r.project_locations;
    if (!loc || locationClosed(loc.status) || projectClosed(loc.projects)) continue;
    const e = get(r.personnel_id, loc.projects!);
    if (!e.locations.some(l => l.assignment_id === r.id)) e.locations.push({ id: loc.id, name: loc.name || 'Location', assignment_id: r.id });
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.project_name.localeCompare(b.project_name));
  return out;
}

/** Exactly one employer field is written and the others cleared; a customer employer is non-billable. */
export function companyPatch(mode: WorksFor, id: string, current: { employer_customer_id?: string | null; non_billable?: boolean | null }) {
  const ids = quickEmployer(mode, id, id);
  const non_billable = mode === 'customer' ? true : current.employer_customer_id ? false : !!current.non_billable;
  return { ...ids, non_billable };
}
