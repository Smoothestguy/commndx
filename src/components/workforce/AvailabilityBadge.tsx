import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { availabilityView } from "@/lib/availability";

type Props = {
  value: { availability_status?: string | null; availability_updated_at?: string | null; available_from?: string | null };
  className?: string;
};

const TONE: Record<string, string> = {
  available: "border-success/30 bg-success/10 text-success",
  soon: "border-warning/30 bg-warning/10 text-warning",
  not_now: "border-border bg-muted text-foreground",
  on_assignment: "border-border bg-muted text-foreground",
  unknown: "border-dashed text-muted-foreground",
};

/** Availability chip; an answer older than 30 days turns grey and says so. */
export function AvailabilityBadge({ value, className }: Props) {
  const v = availabilityView(value);
  return (
    <Badge
      variant="outline"
      className={cn("whitespace-nowrap text-[11px] font-normal", v.stale ? "border-border bg-muted/50 text-muted-foreground" : TONE[v.key], className)}
      title={v.stale ? "Answered more than 30 days ago" : undefined}
    >
      {v.label}
      {v.detail ? ` · ${v.detail}` : ""}
      {v.stale ? " · stale" : ""}
    </Badge>
  );
}
