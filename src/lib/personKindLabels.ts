// Pure labels and filters for the derived person type (no backend import, so tests can load it).
export type PersonKind = "contract" | "agency" | "customer" | "office";
export type KindRow = { kind: PersonKind; employer: string | null };

/** "Subcontractor: DOM SOLUTIONS" for a subcontractor's workers (kind "agency" = employer is a company vendor that is not the person; the portal switch does not matter); nothing otherwise. */
export const agencyLabel = (k?: KindRow | null) => (k && k.kind === "agency" && k.employer ? `Subcontractor: ${k.employer}` : null);
/** "Subcontractor: DOM SOLUTIONS" for subcontractor workers, "Employed by X" for customer personnel; nothing for our own people. */
export const employedBy = (k?: KindRow | null) => agencyLabel(k) ?? (k && k.kind === "customer" && k.employer ? `Employed by ${k.employer}` : null);
/** Agency names among the given people, sorted, for an agency filter. */
export const agenciesAmong = (ids: string[], kinds?: Record<string, KindRow>) => [...new Set(ids.map((id) => (kinds?.[id]?.kind === "agency" ? kinds[id].employer : null)).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b));
/** Does this person pass the agency filter? "all" = everyone, "none" = not agency personnel, otherwise the agency's name. */
export const matchesAgency = (id: string, filter: string, kinds?: Record<string, KindRow>) => filter === "all" || (filter === "none" ? kinds?.[id]?.kind !== "agency" : kinds?.[id]?.kind === "agency" && kinds[id].employer === filter);

/** The agency's name for agency personnel only; nothing for everyone else. Drives the agency badge and pay type. */
export const agencyOf = (k?: KindRow | null) => (k && k.kind === "agency" && k.employer ? k.employer : null);
/** "FF payroll" or "Subcontractor: {name}" (see `src/lib/payType.ts`). */
export const payTypeOf = (k?: KindRow | null) => (agencyOf(k) ? `Subcontractor: ${agencyOf(k)}` : "FF payroll");
