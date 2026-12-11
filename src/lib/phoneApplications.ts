import type { AppTab } from "./applicationTabs";

/** Statuses the server filters on for each tab of the phone applicants list (same split as tabOf). */
export const TAB_STATUSES: Record<AppTab, string[]> = {
  new: ["submitted", "reviewing", "updated"],
  needs_info: ["needs_info"],
  approved: ["approved"],
  not_selected: ["rejected"],
};

export const PHONE_PAGE_SIZE = 30;

/**
 * One filter per typed word (at most three), matched against the applicant's name, email or phone.
 * A long number is matched on its last four digits so the stored phone format does not matter.
 */
export function applicantSearchClauses(term: string): string[] {
  return term.split(/\s+/).map((w) => w.replace(/[%,()*"\\]/g, "")).filter(Boolean).slice(0, 3).map((w) => {
    const digits = w.replace(/\D/g, "");
    if (digits.length >= 7 && /^[\d\-+.]+$/.test(w)) return `phone.ilike.%${digits.slice(-4)}`;
    return `first_name.ilike.%${w}%,last_name.ilike.%${w}%,email.ilike.%${w}%,phone.ilike.%${w}%`;
  });
}

export const badgeCount = (n: number | null | undefined) => (!n ? "" : n > 99 ? "99+" : String(n));
