// Finding a job posting by what staff remember: its title, project, site name, site number, address or a position.
// Shared by the Job Postings page, the phone Applicants screen and the project page. No I/O.
type Row = {
  project_task_orders?: {
    title?: string | null; location_address?: string | null;
    projects?: { name?: string | null } | null;
    project_locations?: { name?: string | null; project_number?: string | null; city?: string | null; address?: string | null } | null;
    task_order_positions?: { position_label?: string | null }[] | null;
  } | null;
} | null | undefined;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Everything a posting can be found by, as one lower-case line. */
export function postingSearchText(row: Row): string {
  const o = row?.project_task_orders, s = o?.project_locations;
  return norm([o?.title, o?.projects?.name, s?.name, s?.project_number, s?.address, s?.city, o?.location_address, ...(o?.task_order_positions ?? []).map((p) => p.position_label)].filter(Boolean).join(" · "));
}

/** True when every word typed appears somewhere in the posting's text; an empty search matches everything. */
export function postingMatches(row: Row, term: string): boolean {
  const words = norm(term).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = postingSearchText(row);
  return words.every((w) => text.includes(w));
}

/** "November FL Flood · Palm Beach-Traffic Barrier Set Up · #5052" for a result row. */
export function postingPlace(row: Row): string {
  const o = row?.project_task_orders, s = o?.project_locations;
  return [o?.projects?.name, s?.name ?? "No site yet", s?.project_number ? `#${s.project_number}` : null].filter(Boolean).join(" · ");
}
