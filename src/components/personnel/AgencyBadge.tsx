import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { agencyOf, usePersonKinds } from "@/lib/personKind";

/** The one look of the agency badge (owner rule: one consistent colour everywhere, so pay never mixes). */
export const AGENCY_BADGE_CLASS = "inline-block max-w-[12rem] shrink-0 truncate border-agency/50 bg-agency/15 px-1.5 py-0 align-middle text-[10px] font-semibold uppercase tracking-wide text-agency";

/**
 * Agency name badge for an agency worker; renders nothing for everyone else. Pass `personId` (the derived person type
 * decides, one cached request for the whole app) or a `name` the caller already resolved.
 */
export function AgencyBadge({ personId, name, className }: { personId?: string | null; name?: string | null; className?: string }) {
  const kinds = usePersonKinds(!name && !!personId).data;
  const agency = name ?? (personId ? agencyOf(kinds?.[personId]) : null);
  if (!agency) return null;
  return <Badge variant="outline" title={`Subcontractor: ${agency}. Paid through the subcontractor's invoice, not Fairfield payroll.`} data-testid="agency-badge" className={cn(AGENCY_BADGE_CLASS, className)}>{agency}</Badge>;
}
