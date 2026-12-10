import { useRef, useState } from "react";
import { pickLive } from "@/lib/selectedRecord";

/**
 * Selection by id, record from the live list. Drop-in for `useState<T | null>(null)`:
 * the returned record follows the query cache, so an open dialog shows changes immediately
 * and never a stale snapshot of the row that was clicked.
 */
export function useSelectedRecord<T extends { id: string }>(list: readonly T[] | undefined | null) {
  const [id, setId] = useState<string | null>(null);
  const last = useRef<T | null>(null);
  const record = pickLive(list, id, last.current);
  last.current = record;
  const select = (next: T | null) => { last.current = next; setId(next?.id ?? null); };
  return [record, select] as const;
}
