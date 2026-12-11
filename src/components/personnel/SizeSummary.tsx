import { sizeSummary, type Sized } from "@/lib/sizeCounts";

/** Count by size for a crew, so staff can order shirts and water shoes. */
export function SizeSummary({ people, className }: { people: (Sized | null | undefined)[]; className?: string }) {
  if (!people.length) return null;
  const s = sizeSummary(people);
  return (
    <p className={`text-sm text-muted-foreground ${className ?? ""}`} data-testid="size-summary">
      <span className="font-medium text-foreground">Sizes</span> · Shirts: {s.shirts || "none yet"} · Boots: {s.boots || "none yet"}
      {s.missing > 0 && <> · Not given: {s.missing}</>}
    </p>
  );
}
