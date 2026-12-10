// Schedule answers from the newest application (2026-12 chip questions), used by the Workforce filter chips.
// Missing answers never match a chip: only what the applicant actually said counts.
export type ScheduleAnswers = { shift_pref?: string | null; days_per_week?: string | null; long_shifts_ok?: string | null };
export type ScheduleFitKey = "night_ok" | "five_plus_days" | "long_shifts_ok";

export const SCHEDULE_FIT_CHIPS: { key: ScheduleFitKey; label: string }[] = [
  { key: "night_ok", label: "Night shift OK" },
  { key: "five_plus_days", label: "5+ days a week" },
  { key: "long_shifts_ok", label: "12-hour shifts OK" },
];

const yes = (v?: string | null) => /^(yes|s[ií]|y|true)$/i.test(String(v ?? "").trim());

export function scheduleFit(a: ScheduleAnswers | null | undefined, key: ScheduleFitKey): boolean {
  if (!a) return false;
  if (key === "night_ok") return /^(night|either)$/i.test(String(a.shift_pref ?? "").trim());
  if (key === "five_plus_days") { const n = Number(String(a.days_per_week ?? "").trim()); return Number.isInteger(n) && n >= 5 && n <= 7; }
  return yes(a.long_shifts_ok);
}

/** Short line for the applicant drawer, e.g. "Night shift · 6 days/wk · 12-hr OK"; empty when nothing was answered. */
export function scheduleSummary(a: ScheduleAnswers | null | undefined): string {
  if (!a) return "";
  const shift = String(a.shift_pref ?? "").trim(), days = String(a.days_per_week ?? "").trim(), long = String(a.long_shifts_ok ?? "").trim();
  return [
    /^(day|night)$/i.test(shift) ? `${shift[0].toUpperCase()}${shift.slice(1).toLowerCase()} shift only` : /^either$/i.test(shift) ? "Day or night" : "",
    /^[1-7]$/.test(days) ? `${days} day${days === "1" ? "" : "s"}/wk` : "",
    long ? (yes(long) ? "12-hr shifts OK" : "No 12-hr shifts") : "",
  ].filter(Boolean).join(" · ");
}
