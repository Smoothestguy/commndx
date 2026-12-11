import type { QueryClient } from "@tanstack/react-query";

type Row = { id: string; status: string; job_posting_id?: string | null; applicants?: unknown; job_postings?: { project_task_orders?: { project_id?: string | null } | null } | null };
export type ApplicationListFilters = { postingId?: string; status?: string; projectId?: string } | undefined;

/**
 * One cached applications list after an application's status changed.
 * The row takes the new status, leaves a list filtered to another status, and joins a list filtered to the new one
 * (when a copy of the row is known). Other rows keep their identity; an unaffected list is returned as is.
 */
export function moveStatusInList<T extends Row>(list: T[], filters: ApplicationListFilters, id: string, status: string, source?: T | null, applicantStatus?: string): T[] {
  const wanted = !filters?.status || filters.status === status;
  const patch = (r: T): T => ({ ...r, status, ...(applicantStatus && r.applicants ? { applicants: { ...(r.applicants as object), status: applicantStatus } } : {}) });
  if (list.some((r) => r.id === id)) return wanted ? list.map((r) => (r.id === id ? patch(r) : r)) : list.filter((r) => r.id !== id);
  if (!wanted || !source) return list;
  if (filters?.postingId && source.job_posting_id !== filters.postingId) return list;
  if (filters?.projectId && source.job_postings?.project_task_orders?.project_id !== filters.projectId) return list;
  return [patch(source), ...list];
}

/**
 * Show a saved status change at once in every applications list on screen (tabs, counts, open dialog),
 * instead of waiting for the full list to download again. Call it right after the status write succeeds;
 * the caller still invalidates ["applications"] when its whole action settles.
 */
export async function moveApplicationStatus(queryClient: QueryClient, id: string, status: string, applicantStatus?: string): Promise<void> {
  // A refetch started before this write would land afterwards and put the old status back.
  await queryClient.cancelQueries({ queryKey: ["applications"] });
  const lists = queryClient.getQueriesData<Row[]>({ queryKey: ["applications"] });
  let source: Row | null = null;
  for (const [, data] of lists) { source = (Array.isArray(data) ? data.find((r) => r.id === id) : null) ?? source; if (source) break; }
  for (const [key, data] of lists) {
    if (!Array.isArray(data)) continue;
    const next = moveStatusInList(data, key[1] as ApplicationListFilters, id, status, source, applicantStatus);
    if (next !== data) queryClient.setQueryData(key, next);
  }
}
