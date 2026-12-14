/**
 * One place that says which category each staff bell notification belongs to.
 * The Notifications page and the bell filter on the server with these rules, so a category view
 * returns every matching notification, not only the ones inside the latest page.
 * Anything not listed here falls into "other". Notification creation is not affected by this file.
 */
export type NotificationCategory = "onboarding" | "attendance" | "recruiting" | "approvals" | "other";
export type NotificationCategoryFilter = "all" | NotificationCategory;

export const NOTIFICATION_CATEGORIES: { id: NotificationCategoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "onboarding", label: "Onboarding" },
  { id: "attendance", label: "Attendance" },
  { id: "recruiting", label: "Recruiting" },
  { id: "approvals", label: "Approvals" },
  { id: "other", label: "Other" },
];

/** notification_type → category, for every type the app, its functions and the database write. */
export const CATEGORY_TYPES: Record<Exclude<NotificationCategory, "other">, string[]> = {
  onboarding: [
    "personnel_registration", "registration_reversed", "personnel_email_changed",
    "onboarding_started", "onboarding_complete", "onboarding_email_sent", "onboarding_delivery_alert", "onboarding_problem",
    "onboarding_link_resent", "onboarding_link_request_failed", "onboarding_link_request_completed",
  ],
  attendance: [
    "checkin", "arrival_review", "arrival_late", "assignment_declined", "shift_extension",
    "missed_clock_in", "late_clock_in_attempt", "auto_clock_out", "clock_block_cleared", "geofence_violation", "missing_time_entries",
  ],
  recruiting: [
    "recruiting_digest", "new_application", "application_approved", "application_rejected",
    "watchdog_incident", "possible_duplicate", "rate_crew",
  ],
  approvals: [
    "po_approval", "co_approval", "change_order_submitted", "change_order_rejected", "change_order_progress", "change_order_signatures_complete",
    "completion_submitted", "completion_verified", "completion_approved", "completion_rejected",
    "agency_account_request", "agency_proposal", "agency_team_review", "agency_worker_review",
  ],
};

/** Types deliberately left in "other" (listed so a new type is a conscious choice, not an accident). */
export const OTHER_TYPES = [
  "general", "uptime_alert", "ai_watch_digest", "personnel_synced_to_qb", "worker_call_request", "assignment_notification",
  "message_failed", "biometric_review", "agency_terms_accepted", "agency_worker_added", "bulk_notification",
];

/** Any type starting with this is onboarding, including ones added later. */
export const ONBOARDING_PREFIX = "onboarding_";

/** The automatic watch writes one type for several subjects; its title decides the category. */
export const WATCH_TYPE = "ai_watch";
export const WATCH_TITLES: Partial<Record<NotificationCategory, string[]>> = {
  onboarding: ["Onboarding problems"],
  attendance: ["No-show", "Not left yet", "Running late", "Time record check"],
};

const MAPPED = Object.values(CATEGORY_TYPES).flat();
const WATCH_MAPPED = Object.values(WATCH_TITLES).flat();
const quoted = (list: string[]) => list.map((t) => `"${t}"`).join(",");

export const isCategory = (v: string | null | undefined): v is NotificationCategoryFilter =>
  !!v && NOTIFICATION_CATEGORIES.some((c) => c.id === v);

export const categoryLabel = (c: NotificationCategoryFilter) => NOTIFICATION_CATEGORIES.find((x) => x.id === c)?.label ?? "All";

export function categoryOf(type: string, title = ""): NotificationCategory {
  if (type === WATCH_TYPE) {
    for (const [cat, titles] of Object.entries(WATCH_TITLES)) if (titles!.includes(title)) return cat as NotificationCategory;
    return "other";
  }
  for (const [cat, types] of Object.entries(CATEGORY_TYPES)) if (types.includes(type)) return cat as NotificationCategory;
  return type.startsWith(ONBOARDING_PREFIX) ? "onboarding" : "other";
}

/** The server filter for a category, in the query language of the database API. */
export function categoryConditions(cat: NotificationCategoryFilter): { or?: string; notIn?: string; notLike?: string } {
  if (cat === "all") return {};
  if (cat === "other") {
    return {
      notIn: `(${MAPPED.join(",")})`,
      notLike: `${ONBOARDING_PREFIX}%`,
      or: `notification_type.neq.${WATCH_TYPE},title.not.in.(${quoted(WATCH_MAPPED)})`,
    };
  }
  const parts = [`notification_type.in.(${CATEGORY_TYPES[cat].join(",")})`];
  if (cat === "onboarding") parts.push(`notification_type.like.${ONBOARDING_PREFIX}*`);
  const titles = WATCH_TITLES[cat];
  if (titles?.length) parts.push(`and(notification_type.eq.${WATCH_TYPE},title.in.(${quoted(titles)}))`);
  return { or: parts.join(",") };
}

type Filterable<Q> = { or: (f: string) => Q; not: (col: string, op: string, v: string) => Q };

/** Adds the category filter to a select, update or count query on admin_notifications. */
export function applyCategory<Q extends Filterable<Q>>(query: Q, cat: NotificationCategoryFilter): Q {
  const c = categoryConditions(cat);
  let q = query;
  if (c.notIn) q = q.not("notification_type", "in", c.notIn);
  if (c.notLike) q = q.not("notification_type", "like", c.notLike);
  if (c.or) q = q.or(c.or);
  return q;
}

export const NOTIFICATIONS_PAGE_SIZE = 50;
