import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** What an approval will be placed on: the posting's project, its linked site (if any) and the project's active sites. */
export interface SiteOption {
  application_id: string; name: string; request_id: string; request_title: string;
  project_id: string | null; project_name: string | null;
  location_id: string | null; location_name: string | null;
  sites: { id: string; name: string }[];
}
/** Where one approval goes. `location_id` null with `project_only` false lets the server use the linked or only site. */
export interface SiteChoice { location_id: string | null; project_only: boolean }
export type SiteChoices = Record<string, SiteChoice>;
export const PROJECT_ONLY = "project";
/** One question per staffing request that has no site, however many people are approved on it. */
export interface SiteQuestion { request_id: string; title: string; project_name: string; sites: { id: string; name: string }[]; people: string[] }
type Request = { questions: SiteQuestion[]; resolve: (answers: Record<string, string> | null) => void };
export type SitePickRequest = Request;

/** Staff are asked only when the request has no site and the project has more than one active site. */
export const needsSiteChoice = (o: SiteOption) => !o.location_id && o.sites.length > 1;

export function siteQuestions(options: SiteOption[]): SiteQuestion[] {
  const out = new Map<string, SiteQuestion>();
  for (const o of options.filter(needsSiteChoice)) {
    const q = out.get(o.request_id) ?? { request_id: o.request_id, title: o.request_title, project_name: o.project_name ?? "this project", sites: o.sites, people: [] };
    q.people.push(o.name);
    out.set(o.request_id, q);
  }
  return [...out.values()];
}

/** Answers are per request (a site id or PROJECT_ONLY); everyone else follows the linked or only site. */
export function choicesFrom(options: SiteOption[], answers: Record<string, string>): SiteChoices {
  const out: SiteChoices = {};
  for (const o of options) {
    const a = needsSiteChoice(o) ? answers[o.request_id] : undefined;
    out[o.application_id] = a === PROJECT_ONLY ? { location_id: null, project_only: true } : { location_id: a ?? null, project_only: false };
  }
  return out;
}

let listener: ((r: Request | null) => void) | null = null;
export function subscribeSitePick(fn: (r: Request | null) => void) {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
}
function askSites(questions: SiteQuestion[]): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    if (!listener) { resolve(null); return; }
    listener({ questions, resolve: (a) => { listener?.(null); resolve(a); } });
  });
}

export async function fetchSiteOptions(applicationIds: string[]): Promise<SiteOption[]> {
  if (!applicationIds.length) return [];
  const { data, error } = await (supabase as any).rpc("approval_site_options", { p_application_ids: applicationIds });
  if (error) throw new Error("Could not check which site this posting belongs to. Nothing was changed — please try again.");
  return (data ?? []) as SiteOption[];
}

/** Before any write: asks "Which site?" when needed. Null means staff cancelled. */
export async function resolveSiteChoices(applicationIds: string[]): Promise<SiteChoices | null> {
  const options = await fetchSiteOptions(applicationIds);
  const questions = siteQuestions(options);
  const answers = questions.length ? await askSites(questions) : {};
  return answers ? choicesFrom(options, answers) : null;
}

export interface PlacementResult {
  ok: boolean; reason?: string; project_added?: boolean; project_name?: string | null;
  location_id?: string | null; location_name?: string | null; site_status?: "active" | "pending" | "already" | "full" | "closed" | "missing" | null; role_label?: string | null;
}

/** One sentence for the toast; `warn` when the site could not take the person. */
export function placementMessage(r: PlacementResult): { text: string; warn: boolean } | null {
  if (!r?.ok) return r?.reason === "no_project" ? null : { text: "Approved, but they were not added to a roster. Add them from the site's Roster tab.", warn: true };
  const site = r.location_name ?? "the site";
  switch (r.site_status) {
    case "pending": return { text: `On the ${site} roster — pending onboarding`, warn: false };
    case "active": return { text: `Added to the ${site} roster`, warn: false };
    case "already": return { text: `Already on the ${site} roster`, warn: false };
    case "full": return { text: `${site} is full for ${r.role_label || "this position"} — added to the project roster only`, warn: true };
    case "closed": return { text: `${site} is closed — added to the project roster only`, warn: true };
    default: return r.project_added ? { text: `Added to the ${r.project_name ?? "project"} roster`, warn: false } : null;
  }
}

export const PLACEMENT_KEYS = ["project-people", "personnel-project-assignments", "project-roster", "project-personnel-roster", "personnel-with-assets", "location-assignments", "location-pending", "location-requirements", "location-staffing-summary", "attendance-roster", "home-daily", "phone-today", "project-locations", "location-authorization", "customer-project-counts", "deployment-alerts", "open-postings", "personnel-current-status"];

/** Project roster + site roster for an approved application, in one audited server call. Sends nothing to the worker. */
export async function placeApproved(queryClient: QueryClient, applicationId: string, personnelId: string | null, choice?: SiteChoice): Promise<PlacementResult> {
  const { data, error } = await (supabase as any).rpc("place_approved_application", {
    p_application_id: applicationId, p_personnel_id: personnelId, p_location_id: choice?.location_id ?? null, p_project_only: choice?.project_only ?? false,
  });
  for (const key of PLACEMENT_KEYS) queryClient.invalidateQueries({ queryKey: [key] });
  if (error) throw error;
  return (data ?? { ok: false }) as PlacementResult;
}

/** Open slots per position for a site: needed − active − pending, never below zero. */
export function openSlots(byRole: Record<string, { needed: number; assigned: number; pending?: number }>): { label: string; open: number }[] {
  return Object.entries(byRole).map(([label, v]) => ({ label, open: Math.max(0, (v.needed || 0) - (v.assigned || 0) - (v.pending || 0)) })).filter((r) => r.open > 0);
}
