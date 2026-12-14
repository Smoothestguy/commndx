import type { InvalidateOptions, InvalidateQueryFilters, QueryClient } from "@tanstack/react-query";

/**
 * One place that says which cached lists show which kind of record.
 * The same person, project or time entry is shown by many differently-named lists ("personnel",
 * "personnel-with-relations", "workforce-pool", "on-site-now" …). A save that refreshed only one of those names left
 * the others showing old data until the page was reloaded. With this map, refreshing any one name refreshes every
 * list of the same kind, for every save in the app, without each save having to know the other names.
 */
export type Entity =
  | "personnel" | "projects" | "locations" | "assignments" | "timeEntries" | "purchaseOrders" | "invoices" | "vendors"
  | "vendorBills" | "customers" | "notifications" | "estimates" | "changeOrders" | "jobOrders" | "applications" | "assets" | "messages";

const ENTITY_KEYS: Record<Entity, RegExp> = {
  personnel: /personnel|^onboarding-review$|^workforce|^bench-|^on-site-now$|^master-applicants$|^staff-profile-gaps|^profile-gaps$|^project-people$|^site-roster-people$|^co-roster$|^demobe-roster$|^mobe-rows$/,
  projects: /^projects?$|^project-(stats|types|closeout|recruiting|roster|people|personnel|vendors|assignments?|day-people)|^events?$|^event-|^recent-projects-panel$|^status-project-options$|^clock-enabled-projects$|^assigned-projects$|^home-daily$/,
  locations: /location|^site-|^home-daily$|^event-on-site$|^checkin-|^arrival-rows$|^visits-window$|^today-visits$|^to-engine|^task-order|^attendance-roster$/,
  assignments: /assignment|roster|^crews?$|^crew-|^assign-site-options$|^project-people$|^on-site-now$|^my-day$|^phone-today$|^location-staffing|^global-location-staffing$|^workforce-pool$|^bench-last-projects$/,
  timeEntries: /time[-_]entr|clock|timesheet|^session-|^today-sessions$|^overhead-analysis$|^deployment-hours$|^weekly-|^week-closeout|^signin-|^late-stays$|^edit(ed)?-stays$|^project-(labor|unbilled|time|supervision)|^visits-window$|^today-visits$|^missing-time-entries$|^location-attendance|^home-daily$/,
  purchaseOrders: /purchase[-_]orders?|^po[-_]|^vendor-bills-by-po$|^subcontractor-purchase|^admin-preview-vendor-pos$/,
  invoices: /invoice|^project-billable-items$|^project-unbilled-labor$/,
  vendors: /^vendors?$|^vendor-(search|documents|invitation|onboarding|hiring|purchase)|^current-(vendor|subcontractor)$|^project-vendor|^event-vendor|^asset-rental-vendors$|^personnel-(by|for)-vendor$|^agency-(accounts|labels)$/,
  vendorBills: /bill/,
  customers: /customer/,
  notifications: /^admin-notifications|^mobile-approvals$/,
  estimates: /estimate/,
  changeOrders: /change[-_]orders?|^co[-_]approval/,
  jobOrders: /job[-_]orders?|^project-rooms$|^room-scope-summary$/,
  applications: /applica|^job-posting|^open-postings$|^stale-|^invite-|^recruiting-metrics$|^watchdog-|^duplicate|^quick-apply-stats$|^requests-needing-site$|^project-recruiting-kpi$/,
  assets: /asset/,
  messages: /^messages$|^conversation|^applicant-messages$|^site-texts$|^project-customer-messages$|^personnel-communication-log$/,
};

export const ENTITIES = Object.keys(ENTITY_KEYS) as Entity[];

/** Which kinds of record a cached list (named by the first part of its key) shows. */
export function entitiesOfKey(root: unknown): Entity[] {
  if (typeof root !== "string") return [];
  return ENTITIES.filter((e) => ENTITY_KEYS[e].test(root));
}

/** Records touched when a list of this name is refreshed. Join tables refresh both sides. */
const matchesAny = (root: unknown, entities: Entity[]) => typeof root === "string" && entities.some((e) => ENTITY_KEYS[e].test(root));

/** Refresh every list that shows this kind of record. Use this in new saves instead of naming single lists. */
export function invalidateEntity(client: QueryClient, ...entities: Entity[]) {
  return rawInvalidate(client)({ predicate: (q) => matchesAny(q.queryKey[0], entities) });
}

/**
 * Refresh exactly the lists under this name and nothing else. For live traffic (a message arriving, a thread being
 * read), where widening to every list of the same kind would reload the bell, templates and contact look-ups.
 */
export function refreshOnly(client: QueryClient, queryKey: readonly unknown[]) {
  return rawInvalidate(client)({ queryKey: [...queryKey] });
}

const RAW = Symbol("rawInvalidate");
type Raw = QueryClient["invalidateQueries"];
const rawInvalidate = (client: QueryClient): Raw => ((client as unknown as Record<symbol, Raw>)[RAW] ?? client.invalidateQueries.bind(client));

/**
 * Makes every existing save use the map: when a save refreshes a list, every other list of the same kind is
 * refreshed with it. Lists that are not on screen are only marked old and reload when next opened.
 * The save's own refresh runs exactly as written; the widening is one step only: a join list such as
 * "personnel-project-assignments" refreshes people, projects and rosters, but those do not cascade further.
 */
export function installEntityInvalidation(client: QueryClient) {
  const store = client as unknown as Record<symbol, Raw>;
  if (store[RAW]) return;
  const raw: Raw = client.invalidateQueries.bind(client);
  store[RAW] = raw;
  client.invalidateQueries = ((filters?: InvalidateQueryFilters, options?: InvalidateOptions) => {
    const asked = raw(filters, options);
    const root = filters?.queryKey?.[0];
    const entities = entitiesOfKey(root);
    if (!entities.length || filters?.exact) return asked;
    const siblings = raw({ predicate: (q) => q.queryKey[0] !== root && matchesAny(q.queryKey[0], entities) }, options);
    return Promise.all([asked, siblings]).then(() => undefined);
  }) as Raw;
}
