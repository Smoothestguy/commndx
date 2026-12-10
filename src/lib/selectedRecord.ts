/** The live row for a selected id: the current list first, else the last known copy of that same id (a row can leave a filtered list while its dialog is open). */
export function pickLive<T extends { id: string }>(list: readonly T[] | undefined | null, id: string | null, last: T | null): T | null {
  if (!id) return null;
  return list?.find((r) => r.id === id) ?? (last?.id === id ? last : null);
}

/** Patch exactly one row by id; every other row keeps its identity. Unknown ids leave the list untouched. */
export function patchRowById<T extends { id: string }>(list: T[], id: string, patch: Partial<T>): T[] {
  let hit = false;
  const next = list.map((r) => (r.id === id ? ((hit = true), { ...r, ...patch }) : r));
  return hit ? next : list;
}
