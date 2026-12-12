import { AgencyBadge } from './AgencyBadge';
/** Same badge as `AgencyBadge`, for callers that already hold the agency name. */
export function AgencyChip({ name }: { name?: string }) {
  return name ? <AgencyBadge name={name} /> : null;
}
