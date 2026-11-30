import type { ContactMatch } from "@/lib/contactMatches";

/** Existing personnel a hire must be offered to link: same normalized phone or email (non-deleted, from find_contact_matches). */
export function hireMatchesFrom(matches: ContactMatch[]): ContactMatch[] {
  return matches.filter((m) => m.entity_type === "personnel" && (m.reasons.includes("same_phone") || m.reasons.includes("same_email")));
}

export type HireDecision = { action: "link"; personnelId: string } | { action: "create"; reason: string } | null;
type Request = { applicantName: string; matches: ContactMatch[]; resolve: (d: HireDecision) => void };

let listener: ((r: Request | null) => void) | null = null;

/** Opens the app-wide "Existing worker found" prompt; resolves null when the manager cancels. */
export function askHireMatch(applicantName: string, matches: ContactMatch[]): Promise<HireDecision> {
  return new Promise((resolve) => {
    if (!listener) { resolve(null); return; }
    listener({ applicantName, matches, resolve: (d) => { listener?.(null); resolve(d); } });
  });
}
export function subscribeHireMatch(fn: (r: Request | null) => void) {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
}
export type HireMatchRequest = Request;

export class HireCancelledError extends Error {
  constructor() { super("Approval cancelled"); this.name = "HireCancelledError"; }
}
