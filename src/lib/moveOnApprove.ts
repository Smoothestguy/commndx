import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** One other project the person is actively assigned to (its sites grouped under it). */
export interface OtherJob { personnel_id: string; project_id: string; project_name: string; locations: string[]; since: string | null; on_site_at: string | null;
  /** True when this is another site of the project being approved for: Move takes them off those sites only, never off the project. */
  same_project?: boolean }
export interface PersonOtherJobs { application_id: string; name: string; this_job: string; personnel_ids: string[]; jobs: OtherJob[]; also_approved: string[] }
export interface Move { personnel_id: string; project_id: string }
/** Decided up front (bulk approve): the worker ids that were checked and what to unassign; empty moves = keep both. */
export interface OtherJobsPreset { known: string[]; moves: Move[] }
export type MoveDecisions = Record<string, Move[]>;
type Request = { people: PersonOtherJobs[]; bulk: boolean; resolve: (d: MoveDecisions | null) => void };
export type MoveOnApproveRequest = Request;

export const hasOtherJob = (p: PersonOtherJobs) => p.jobs.length > 0 || p.also_approved.length > 0;
/** Clocked in on another job right now: Move is never offered, only Keep both or Cancel. */
export const onSiteAt = (p: PersonOtherJobs) => p.jobs.find((j) => j.on_site_at)?.on_site_at ?? null;
export const jobLabel = (j: OtherJob) => (j.locations.length ? `${j.project_name} – ${j.locations.join(", ")}` : j.project_name);
export const sinceLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

/** Default answer: move off every other job, unless the person is on site now (then keep both). */
export function defaultMoves(p: PersonOtherJobs): Move[] {
  if (onSiteAt(p)) return [];
  return p.jobs.map((j) => ({ personnel_id: j.personnel_id, project_id: j.project_id }));
}
/** Only the ticked jobs are unassigned; someone on site is never moved whatever was ticked. */
export function movesFor(p: PersonOtherJobs, tickedProjectIds: string[]): Move[] {
  return defaultMoves(p).filter((m) => tickedProjectIds.includes(m.project_id));
}

let listener: ((r: Request | null) => void) | null = null;
/** Opens the app-wide "on another job" prompt; resolves null when staff cancel. */
export function askMoveOnApprove(people: PersonOtherJobs[], bulk: boolean): Promise<MoveDecisions | null> {
  return new Promise((resolve) => {
    if (!listener) { resolve(null); return; }
    listener({ people, bulk, resolve: (d) => { listener?.(null); resolve(d); } });
  });
}
export function subscribeMoveOnApprove(fn: (r: Request | null) => void) {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
}

/** Every application asked about comes back, with empty lists when the person has no other job. */
/** The server function is missing the newer argument (database update not applied yet): repeat the call the older way. */
const isOlderServer = (error: { code?: string; message?: string } | null) => error?.code === "PGRST202" || /could not find the function/i.test(String(error?.message ?? ""));

/**
 * `sites` maps an application to the site the person will land on (the posting's site or the "Which site?" answer):
 * with it, being active on a different site of the same project counts as another job.
 */
export async function fetchOtherJobs(applicationIds: string[], links: Record<string, string> = {}, sites: Record<string, string> = {}): Promise<PersonOtherJobs[]> {
  if (!applicationIds.length) return [];
  let { data, error } = await (supabase as any).rpc("approval_other_jobs", { p_application_ids: applicationIds, p_links: links, p_sites: sites });
  if (isOlderServer(error)) ({ data, error } = await (supabase as any).rpc("approval_other_jobs", { p_application_ids: applicationIds, p_links: links }));
  if (error) throw new Error("Could not check whether this person is on another job. Nothing was changed — please try again.");
  return (data ?? []) as PersonOtherJobs[];
}

const ROSTER_KEYS = ["personnel-project-assignments", "personnel-with-assets", "location-assignments", "location-requirements", "location-staffing-summary", "attendance-roster", "assignment-confirmations", "home-daily", "phone-today", "project-locations", "location-authorization", "customer-project-counts", "deployment-alerts", "asset-assignments", "location-roster-assets", "personnel", "workforce"];

/** Unassign from the chosen other jobs (history kept, audited server-side) and refresh every crew list and count. */
export async function runMoves(queryClient: QueryClient, applicationId: string, moves: Move[], toLocationId: string | null = null) {
  if (!moves.length) return 0;
  let { data, error } = await (supabase as any).rpc("move_personnel_on_approval", { p_application_id: applicationId, p_moves: moves, p_to_location: toLocationId });
  if (isOlderServer(error)) ({ data, error } = await (supabase as any).rpc("move_personnel_on_approval", { p_application_id: applicationId, p_moves: moves }));
  for (const key of ROSTER_KEYS) queryClient.invalidateQueries({ queryKey: [key] });
  if (error) throw error;
  return Number(data?.moved ?? 0);
}
