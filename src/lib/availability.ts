import { formatLocalDate } from "@/lib/dateUtils";

/** Availability shown in Workforce and the recall list. The answer itself is recorded server-side. */
export type AvailabilityKey = "available" | "soon" | "not_now" | "on_assignment" | "unknown";

export const AVAILABILITY_STALE_DAYS = 30;
export const DEFAULT_AVAILABILITY_TEXT =
  "Fairfield Response Group: are you available for deployment work? Reply 1 = now, 2 = in 2 weeks, 3 = not now. Reply STOP to opt out.";

export const AVAILABILITY_CHIPS: { key: AvailabilityKey; label: string }[] = [
  { key: "available", label: "Available" },
  { key: "soon", label: "Soon" },
  { key: "not_now", label: "Not now" },
  { key: "unknown", label: "Unknown" },
];

type Source = { availability_status?: string | null; availability_updated_at?: string | null; available_from?: string | null };

export function availabilityKey(status: string | null | undefined): AvailabilityKey {
  if (status === "available") return "available";
  if (status === "available_soon") return "soon";
  if (status === "unavailable") return "not_now";
  if (status === "on_assignment") return "on_assignment";
  return "unknown";
}

/** An answer older than 30 days is still shown, but greyed out as stale. */
export function availabilityView(a: Source, now: number = Date.now()) {
  const key = availabilityKey(a.availability_status);
  const at = a.availability_updated_at ? Date.parse(a.availability_updated_at) : NaN;
  const stale = key !== "unknown" && (Number.isNaN(at) || now - at > AVAILABILITY_STALE_DAYS * 86400000);
  const label = { available: "Available", soon: "Soon", not_now: "Not now", on_assignment: "On assignment", unknown: "Unknown" }[key];
  const detail = key === "soon" && a.available_from ? `from ${formatLocalDate(a.available_from, "MMM d")}` : null;
  return { key, label, stale, detail };
}

/** Recall order: available, then soon, then unknown, then not now. */
export const availabilityRank = (status: string | null | undefined): number =>
  ({ available: 0, soon: 1, unknown: 2, on_assignment: 2, not_now: 3 })[availabilityKey(status)];
