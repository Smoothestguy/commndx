// Day actions in the site roster (row menu, bulk bar, side panel): who can get which action today.
// Same rules as the day list below the table (src/lib/dayStatus.ts): being on site always wins, day marks are
// only for people on the roster with no time today, signature links need a stay, nothing here sends a text.
import type { Resolution } from "./dayStatus";

export const TODAY_MARKS: Resolution[] = ["day_off", "other_site", "no_show"];
export const TODAY_MARK_LABEL: Record<Resolution, string> = { day_off: "Day off", other_site: "At other site", no_show: "No-show" };

export type TodayFacts = {
  /** Active on this site's roster (not pending onboarding, not unassigned from the project). */
  onRoster: boolean;
  /** Has a stay that started today at this site. */
  hasStay: boolean;
  mark: Resolution | null;
};

export function todayActions(p: TodayFacts) {
  const open = p.onRoster && !p.hasStay;
  return {
    markOnSite: open,
    marks: open ? TODAY_MARKS.filter((m) => m !== p.mark) : [],
    clearMark: !!p.mark,
    signature: p.hasStay,
    times: p.onRoster || p.hasStay,
  };
}

export type BulkToday = "on_site" | "day_off" | "no_show";
/** Bulk bar: the selected people the action applies to, and those left unchanged (already on site, or not on the roster). */
export function splitForToday<T extends TodayFacts>(rows: T[], action: BulkToday): { ok: T[]; skipped: T[] } {
  const fits = (r: T) => { const a = todayActions(r); return action === "on_site" ? a.markOnSite : a.marks.includes(action); };
  return { ok: rows.filter(fits), skipped: rows.filter((r) => !fits(r)) };
}

/** Why a selected person was left unchanged, for the note after a bulk action. */
export function skipReason(p: TodayFacts, action: BulkToday): string {
  if (!p.onRoster) return "not on this roster";
  if (p.hasStay) return "already on site today";
  return action === "on_site" ? "" : `already ${TODAY_MARK_LABEL[action as Resolution].toLowerCase()}`;
}

/** The per-site switch in the day list (owner wording). Off for every site by default; turning it on asks first and is logged with who did it. The roster never texts on a mark. */
export const SIGNATURE_TEXT_LABEL = "Texts each person when marked on site";
export const SIGNATURE_TEXT_CONFIRM = "Turn this on for this site? Every person you mark on site from the day list will be texted a signature link right away. Your name is logged with this change.";
