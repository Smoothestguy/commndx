// People still shown as assigned to a site that has closed (or whose project ended), grouped for review.
export type ClosedSiteRow = {
  assignment_id: string; personnel_id: string; name: string; role_label: string | null; location_id: string; location_name: string;
  project_name: string | null; site_status: string; assigned_at: string; end_date: string; end_source: string; on_site_now: boolean;
};
export type ClosedSiteGroup = { location_id: string; location_name: string; project_name: string | null; site_status: string; end_date: string; end_source: string; rows: ClosedSiteRow[] };

export function groupClosedSites(rows: ClosedSiteRow[]): ClosedSiteGroup[] {
  const map = new Map<string, ClosedSiteGroup>();
  for (const r of rows) {
    let g = map.get(r.location_id);
    if (!g) { g = { location_id: r.location_id, location_name: r.location_name, project_name: r.project_name, site_status: r.site_status, end_date: r.end_date, end_source: r.end_source, rows: [] }; map.set(r.location_id, g); }
    g.rows.push(r);
  }
  return [...map.values()];
}

/** Assignments that can be ended now: someone clocked in on the site is never ended. */
export const endable = (rows: ClosedSiteRow[], chosen: ReadonlySet<string>) => rows.filter((r) => chosen.has(r.assignment_id) && !r.on_site_now).map((r) => r.assignment_id);
