export const UNASSIGNED_POSITION = "Unassigned position";

export interface RosterGroup<T> { label: string; needed: number; filled: number; pending: number; people: T[] }

const rank = (k: string) => (/supervisor|lead|foreman/i.test(k) ? 0 : /operator/i.test(k) ? 1 : k === UNASSIGNED_POSITION ? 9 : 2);

/**
 * A site roster grouped by position: every required position shows even when empty ("General Labor 0/50"),
 * people without a position go under "Unassigned position", and pending-onboarding people never count as filled.
 */
export function rosterGroups<T extends { role_label: string | null }>(
  byRole: Record<string, { needed: number }>,
  active: readonly T[],
  pending: readonly { role_label: string | null }[],
): RosterGroup<T>[] {
  const groups = new Map<string, RosterGroup<T>>();
  const get = (label: string) => { let g = groups.get(label); if (!g) { g = { label, needed: 0, filled: 0, pending: 0, people: [] }; groups.set(label, g); } return g; };
  for (const [label, v] of Object.entries(byRole)) if ((v.needed || 0) > 0) get(label).needed = v.needed;
  for (const a of active) { const g = get(a.role_label || UNASSIGNED_POSITION); g.filled += 1; g.people.push(a); }
  for (const p of pending) get(p.role_label || UNASSIGNED_POSITION).pending += 1;
  return [...groups.values()].sort((a, b) => rank(a.label) - rank(b.label) || a.label.localeCompare(b.label));
}
