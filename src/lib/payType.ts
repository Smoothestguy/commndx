// Pay separation (owner rule): an agency worker's hours are never Fairfield payroll. They roll only into their
// agency's weekly statement/invoice at the agency task order rates. Pure helpers, so exports, filters and tests agree.
export const FF_PAYROLL = "FF payroll";
/** "FF payroll" for our own people, "Subcontractor: DOM SOLUTIONS" for a subcontractor's worker (an agency is a subcontractor with the portal on). */
export const payTypeLabel = (agency?: string | null) => (agency ? `Subcontractor: ${agency}` : FF_PAYROLL);
export const isFfPayroll = (label: string) => label === FF_PAYROLL;
/** FF payroll first, then subcontractors by name. */
export const payTypeSort = (a: string, b: string) => Number(!isFfPayroll(a)) - Number(!isFfPayroll(b)) || a.localeCompare(b);
export const payTypesAmong = (labels: string[]) => [...new Set(labels)].sort(payTypeSort);
export const matchesPayType = (label: string, filter: string) => filter === "all" || label === filter;
/** Hours split FF payroll vs each subcontractor. */
export function splitByPayType<T>(rows: T[], labelOf: (r: T) => string, hoursOf: (r: T) => number) {
  const m = new Map<string, { payType: string; hours: number; rows: T[] }>();
  for (const r of rows) {
    const k = labelOf(r);
    const g = m.get(k) ?? { payType: k, hours: 0, rows: [] as T[] };
    g.hours += hoursOf(r) || 0; g.rows.push(r); m.set(k, g);
  }
  return [...m.values()].sort((a, b) => payTypeSort(a.payType, b.payType));
}
/** The message shown when someone tries to pay a subcontractor's worker directly (an agency is a subcontractor with the portal on). Always names the subcontractor. */
export const agencyPayBlock = (name: string, agency: string, what = "Fairfield payroll") =>
  `${name || "This person"} works for the subcontractor ${agency} and is paid only through that subcontractor's invoice, not ${what}.`;
