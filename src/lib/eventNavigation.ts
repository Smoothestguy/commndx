export const EVENT_TABS = ['event', 'locations', 'people', 'financials', 'docs'] as const;
export function eventTabDestination(tab: string | null) {
  if (tab === 'deployment' || tab === 'crew' || tab === 'time') return 'locations';
  // Recruiting moved to the Recruiting center; its roster and crews live under People.
  if (tab === 'recruiting' || tab === 'staffing') return 'people';
  return EVENT_TABS.find(t => t === tab) ?? 'event';
}
