// Display helpers for the recruiting metrics computed in the database (recruiting_metrics).
export const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v)}%`);

/** 0.4 → "24 min", 12.4 → "12 h", 60 → "2.5 d". */
export function hoursLabel(h: number | null | undefined): string {
  if (h == null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${(h / 24).toFixed(1)} d`;
}
export const daysLabel = (d: number | null | undefined) => (d == null ? "—" : `${d < 10 ? d.toFixed(1) : Math.round(d)} d`);

export const METRIC_HELP = {
  first_action: "Half of applicants were contacted or decided within this time of applying (only those who got a response count).",
  approve: "Approved applications ÷ all applications.",
  fill: "Posting created → the approval that filled the last open spot. Empty until a posting is fully filled.",
  show: "Approved and assigned people who logged time on the project ÷ everyone assigned.",
  retention: "Of people whose first shift was 30+ days ago: still assigned, or still working 30 days later.",
} as const;
