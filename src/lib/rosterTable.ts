// Site roster table: one status, one "last text" and the summary counts per person, derived from records that
// already exist (roster entry, first-day check-in, arrival, today's stays, texts). Nothing here is stored.
import type { CrewKey } from "./shiftCrew";

export type RosterStatus = "on_site" | "checked_in" | "booked" | "pending" | "cant_make_it" | "unassigned";
export const ROSTER_STATUS_LABEL: Record<RosterStatus, string> = {
  on_site: "On site", checked_in: "Checked in", booked: "Booked", pending: "Pending onboarding", cant_make_it: "Can't make it", unassigned: "Unassigned",
};
export const ROSTER_STATUS_ORDER: RosterStatus[] = ["on_site", "checked_in", "booked", "pending", "cant_make_it", "unassigned"];

/**
 * Off the roster wins (can't make it / unassigned), then pending onboarding, then being on site today,
 * then the first-day check-in. Everyone else on the roster is booked.
 */
export function rosterRowStatus(p: { onRoster: boolean; demobilized?: boolean; pending?: boolean; stayToday?: boolean; checkin?: string | null }): RosterStatus {
  if (!p.onRoster || p.demobilized) return p.checkin === "cant_make_it" ? "cant_make_it" : "unassigned";
  if (p.pending) return "pending";
  if (p.stayToday) return "on_site";
  if (p.checkin === "checked_in" || p.checkin === "kept") return "checked_in";
  return "booked";
}

export type RosterFilter = "day" | "night" | "unset" | "checked_in" | "on_site" | "late" | "not_arrived" | "onboarding" | "wants_back"
  | "call_list" | "review" | "cant_make_it" | "unassigned" | "no_phone" | "text_failed";

export type RosterFacts = {
  onRoster: boolean; pending: boolean; crew: CrewKey; status: RosterStatus; checkin: string | null; stayToday: boolean; late: boolean; notArrived: boolean;
  onboardingDone: boolean | null; wantsBack: boolean; callList: boolean; needsReview: boolean; phoneMissing: boolean; textFailed: boolean;
};

/** Counted people are on the roster and active; pending onboarding people only count under Total and Onboarding incomplete. */
export function matchesRosterFilter(r: RosterFacts, f: RosterFilter): boolean {
  const active = r.onRoster && !r.pending;
  switch (f) {
    case "day": case "night": case "unset": return active && r.crew === f;
    case "checked_in": return active && (r.checkin === "checked_in" || r.checkin === "kept");
    case "on_site": return active && r.stayToday;
    case "late": return active && r.late;
    case "not_arrived": return active && r.notArrived;
    // Pending people always carry onboardingDone = false, except agency workers, who only count when their photo is missing.
    case "onboarding": return r.onRoster && r.onboardingDone === false;
    case "wants_back": return r.wantsBack;
    case "call_list": return active && r.callList;
    case "review": return r.needsReview;
    case "cant_make_it": return r.status === "cant_make_it";
    case "unassigned": return r.status === "unassigned";
    case "no_phone": return r.onRoster && r.phoneMissing;
    case "text_failed": return r.onRoster && r.textFailed;
  }
}

export const ROSTER_FILTERS: RosterFilter[] = ["day", "night", "unset", "checked_in", "on_site", "late", "not_arrived", "onboarding", "wants_back", "call_list", "review", "cant_make_it", "unassigned", "no_phone", "text_failed"];
export function rosterCounts(rows: RosterFacts[]): Record<RosterFilter, number> & { total: number } {
  const n = { total: rows.filter((r) => r.onRoster).length } as Record<RosterFilter, number> & { total: number };
  for (const f of ROSTER_FILTERS) n[f] = rows.filter((r) => matchesRosterFilter(r, f)).length;
  return n;
}

/** Last four digits only; the full number never shows in the table. */
export function phoneLast4(phone?: string | null): string {
  const d = String(phone ?? "").replace(/\D/g, "");
  return d.length >= 4 ? `•${d.slice(-4)}` : "";
}

export type LastText = { label: "Confirmed" | "Opened" | "Delivered" | "Sent" | "Failed"; at: string } | null;
/** The worker's own confirmation wins; otherwise the newest text to them at this site and how far it got. */
export function lastText(c: { status?: string | null; sent_at?: string | null; opened_at?: string | null; received_at?: string | null } | null | undefined,
  m: { status?: string | null; created_at?: string | null; status_at?: string | null } | null | undefined): LastText {
  if (c?.status === "confirmed" && c.received_at) return { label: "Confirmed", at: c.received_at };
  const linkAt = c?.status === "opened" ? c.opened_at ?? c.sent_at : c?.sent_at;
  const msgAt = m?.created_at ?? null;
  if (m && msgAt && (!c?.sent_at || msgAt >= c.sent_at)) {
    if (m.status === "failed") return { label: "Failed", at: m.status_at ?? msgAt };
    if (c?.status === "opened" && linkAt && linkAt >= msgAt) return { label: "Opened", at: linkAt };
    return { label: m.status === "delivered" ? "Delivered" : "Sent", at: m.status === "delivered" ? m.status_at ?? msgAt : msgAt };
  }
  if (c?.status === "opened" && linkAt) return { label: "Opened", at: linkAt };
  if (c?.sent_at) return { label: "Sent", at: c.sent_at };
  return null;
}

/** Hours worked today: closed stays plus the running one. */
export function hoursSoFar(stays: { in_at: string; out_at: string | null; hours?: number | null }[], now: number): number {
  return stays.reduce((n, s) => n + (s.out_at ? Number(s.hours) || Math.max(0, (Date.parse(s.out_at) - Date.parse(s.in_at)) / 3600e3) : Math.max(0, (now - Date.parse(s.in_at)) / 3600e3)), 0);
}
