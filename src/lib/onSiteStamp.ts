// Supervisor fallback for a signature the worker could not give by link: instead of a drawn signature, the
// signature box carries a plain stamp saying who verified it on site and when. Nothing imitates handwriting.
export const ON_SITE_REASONS = ["Signed the paper sheet on site", "No phone or no signal on site", "Phone number changed", "Could not receive the code"] as const;

/** Local "MM/DD/YYYY HHmm" in military time, as the rest of the sheets show time. */
export function stampTime(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}/${p(d.getDate())}/${d.getFullYear()} ${p(d.getHours())}${p(d.getMinutes())}`;
}
export const stampLines = (supervisor: string, at = new Date()) => ["SIGNED ON SITE", `Verified by ${supervisor.trim() || "Supervisor"}`, stampTime(at)];

/** Transparent PNG (base64, no data: prefix) for the signature box. */
export function onSiteStampPng(supervisor: string, at = new Date()): string {
  const c = document.createElement("canvas"); c.width = 600; c.height = 180;
  const g = c.getContext("2d"); if (!g) throw new Error("Stamp unavailable");
  const [a, b, d] = stampLines(supervisor, at);
  g.fillStyle = "#111"; g.strokeStyle = "#111"; g.lineWidth = 3; g.textAlign = "center";
  g.strokeRect(6, 6, 588, 168);
  g.font = "bold 40px Helvetica, Arial, sans-serif"; g.fillText(a, 300, 62);
  g.font = "26px Helvetica, Arial, sans-serif"; g.fillText(b, 300, 108, 560);
  g.font = "24px Helvetica, Arial, sans-serif"; g.fillText(d, 300, 148);
  return c.toDataURL("image/png").split(",")[1];
}
