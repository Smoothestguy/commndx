export interface NeedsSiteRequest { id: string; title: string; project_id: string; project_name: string; open: boolean; sites: { id: string; name: string }[] }
type Row = { id: string; title: string | null; project_id: string; location_id: string | null; projects?: { name?: string | null; deleted_at?: string | null; archived_at?: string | null; status?: string | null; stage?: string | null } | null; job_postings?: { is_open?: boolean | null }[] | null };
type Site = { id: string; name: string; project_id: string; status?: string | null };
const LIVE_PROJECT = (p: Row["projects"]) => !!p && !p.deleted_at && !p.archived_at && p.status !== "completed" && !["complete", "canceled"].includes(p.stage || "");
/** Staffing requests with no site, on live projects that have at least one active site to pick. Open postings first. */
export function needsSiteRequests(rows: Row[], sites: Site[]): NeedsSiteRequest[] {
  return rows.filter((r) => !r.location_id && LIVE_PROJECT(r.projects)).map((r) => ({
    id: r.id, title: r.title || "Staffing request", project_id: r.project_id, project_name: r.projects?.name || "Project",
    open: (r.job_postings ?? []).some((j) => j.is_open),
    sites: sites.filter((s) => s.project_id === r.project_id && s.status === "active").map((s) => ({ id: s.id, name: s.name })).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((r) => r.sites.length > 0).sort((a, b) => Number(b.open) - Number(a.open) || a.title.localeCompare(b.title));
}
