// Applicant triage scoring helpers. Scores are computed in the database (score_application);
// this module only reads them: bands, per-position ranking and the shortlist filter chips.

export interface ScoreComponent { key: string; label: string; points: number; max: number; reason: string }
export interface ScoreBreakdown {
  version?: number;
  components?: ScoreComponent[];
  skill_by_position?: Record<string, { points: number; reason: string }>;
  applied_position?: string | null;
  distance_miles?: number | null;
  worked_for_us?: boolean;
  flags?: { key: string; label: string }[];
}
export interface ScoredApplication {
  /** Exact position applied for; older applications only carry the label in answers. */
  position_id?: string | null;
  answers?: unknown;
  status: string;
  score?: number | null;
  score_breakdown?: unknown;
  submitted_at?: string | null;
  created_at: string;
}

export type ScoreBand = "high" | "mid" | "low";
/** ≥70 green, 40–69 amber, <40 gray. */
export const scoreBand = (score: number): ScoreBand => (score >= 70 ? "high" : score >= 40 ? "mid" : "low");

export const PENDING_STATUSES = ["submitted", "updated", "needs_info", "reviewing"];
export const isPending = (status: string) => PENDING_STATUSES.includes(status);

export const breakdownOf = (app: ScoredApplication): ScoreBreakdown =>
  app.score_breakdown && typeof app.score_breakdown === "object" ? (app.score_breakdown as ScoreBreakdown) : {};

export const hasFlag = (app: ScoredApplication, key: string) => (breakdownOf(app).flags ?? []).some((f) => f.key === key);

const DAY = 86400000;
export const ageDays = (app: ScoredApplication, now = Date.now()) =>
  (now - new Date(app.submitted_at || app.created_at).getTime()) / DAY;

/** Closed-posting cleanup applies to pending applications older than 14 days. */
export const isStale = (app: ScoredApplication, now = Date.now()) => isPending(app.status) && ageDays(app, now) > 14;

/** Score as if the applicant were considered for `label`: swaps in that position's skill points. */
export function positionScore(app: ScoredApplication, label: string): number {
  const total = app.score ?? 0;
  if (hasFlag(app, "do_not_rehire")) return 0;
  const b = breakdownOf(app);
  const skill = b.components?.find((c) => c.key === "skill")?.points ?? 0;
  const want = label.trim().toLowerCase();
  const entry = Object.entries(b.skill_by_position ?? {}).find(([k]) => k.trim().toLowerCase() === want);
  if (!entry) return total;
  return Math.max(0, Math.min(100, total - skill + entry[1].points));
}

export interface PositionRef { id?: string | null; position_label: string }

/** Which position the applicant chose: position_id first, the answer label as fallback. */
export function appliedTo(app: ScoredApplication, position: PositionRef): "this" | "other" | "none" {
  if (app.position_id) return position.id ? (app.position_id === position.id ? "this" : "other") : "none";
  const ans = app.answers && typeof app.answers === "object" ? (app.answers as Record<string, unknown>).position_applying_for : null;
  const label = typeof ans === "string" ? ans.trim().toLowerCase() : "";
  if (!label) return "none";
  return label === position.position_label.trim().toLowerCase() ? "this" : "other";
}

/**
 * Pending applicants best matching a position, best first. Someone who chose a different position on
 * this posting belongs on that position's list, not this one; applicants with no choice appear on all.
 */
export function topForPosition<T extends ScoredApplication>(apps: T[], position: string | PositionRef, limit = 10): T[] {
  const ref: PositionRef = typeof position === "string" ? { position_label: position } : position;
  const label = ref.position_label;
  return apps
    .filter((a) => isPending(a.status) && !hasFlag(a, "do_not_rehire") && (typeof position === "string" || appliedTo(a, ref) !== "other"))
    .map((a) => ({ a, s: positionScore(a, label) }))
    .sort((x, y) => y.s - x.s || ageDays(x.a) - ageDays(y.a))
    .slice(0, limit)
    .map((x) => x.a);
}

export const TRIAGE_FILTERS = [
  { key: "high", label: "High score" },
  { key: "near", label: "Near site (≤50 mi)" },
  { key: "worked", label: "Worked for us" },
  { key: "waiting", label: "Pending > 7 days" },
] as const;
export type TriageFilterKey = (typeof TRIAGE_FILTERS)[number]["key"];

export function matchesTriage(app: ScoredApplication, key: TriageFilterKey, now = Date.now()): boolean {
  const b = breakdownOf(app);
  switch (key) {
    case "high": return (app.score ?? 0) >= 70;
    case "near": return typeof b.distance_miles === "number" && b.distance_miles <= 50;
    case "worked": return b.worked_for_us === true;
    case "waiting": return isPending(app.status) && ageDays(app, now) > 7;
  }
}
export const matchesAllTriage = (app: ScoredApplication, keys: Iterable<TriageFilterKey>, now = Date.now()) =>
  [...keys].every((k) => matchesTriage(app, k, now));

/** Merge tags for the stale-cleanup text, e.g. {{project_name}}. */
export const fillMergeTags = (template: string, tags: Record<string, string>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => tags[k] ?? "");

export const STALE_CLEANUP_DEFAULT_MESSAGE =
  "Thanks for applying to {{project_name}}. This crew is full, but we'll keep you on file and text you about the next job. Reply STOP to opt out.";
