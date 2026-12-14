/** One tap, one submit: helpers that keep a finished onboarding from being sent or saved twice. */

export const SUBMITTING_WORDS = { en: "Submitting…", es: "Enviando…" } as const;

/**
 * Runs `work` unless a run is already under way. The flag is set before anything is awaited, so a second
 * tap during the first run does nothing, and it is always released, also when `work` returns early or fails.
 */
export async function runOnce<T>(busy: { current: boolean }, setBusy: (busy: boolean) => void, work: () => Promise<T>): Promise<T | undefined> {
  if (busy.current) return undefined;
  busy.current = true;
  setBusy(true);
  try {
    return await work();
  } finally {
    busy.current = false;
    setBusy(false);
  }
}

/** Each uploaded file is sent once: the first entry per document type and file path wins. */
export function uniqueDocuments<T extends { document_type?: string | null; path?: string | null }>(docs: T[] | null | undefined): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const doc of docs ?? []) {
    const key = `${doc?.document_type ?? ""}\u0000${doc?.path ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(doc);
  }
  return out;
}

/** A stored file is removed only when we know no other document row still points at it. */
export function canRemoveStoredFile(otherRows: number | null | undefined, lookupFailed: boolean): boolean {
  return !lookupFailed && otherRows === 0;
}
