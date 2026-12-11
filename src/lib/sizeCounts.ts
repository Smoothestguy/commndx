import { SHIRT_SIZES } from "../../supabase/functions/_shared/assignmentConfirm";

export type Sized = { shirt_size?: string | null; boot_size?: string | null };

/** One roster cell: "L · boot 10.5". */
export const sizesLabel = (g?: Sized | null) => [g?.shirt_size || null, g?.boot_size ? `boot ${g.boot_size}` : null].filter(Boolean).join(" · ");

/** "9×3, 10×4": each size with how many people wear it, in size order. */
export function sizeCounts(values: (string | null | undefined)[], order?: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) { const k = (v ?? "").trim(); if (k) counts.set(k, (counts.get(k) ?? 0) + 1); }
  const rank = (s: string) => (order ? (order.indexOf(s) < 0 ? 999 : order.indexOf(s)) : Number(s));
  return [...counts.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])).map(([s, n]) => `${s}×${n}`).join(", ");
}

/** What staff need to order for a crew, and how many people have not answered yet. */
export function sizeSummary(people: (Sized | null | undefined)[]) {
  return {
    shirts: sizeCounts(people.map((p) => p?.shirt_size), SHIRT_SIZES),
    boots: sizeCounts(people.map((p) => p?.boot_size)),
    missing: people.filter((p) => !p?.shirt_size || !p?.boot_size).length,
  };
}
