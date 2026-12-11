// Shared by the project page's postings summary: the one-line text and the links into Staffing → Applications. No I/O.
/** The one-line summary kept on the Locations tab: "7 postings · 115 new · 58 approved". */
export const staffingLine = (t: { open: number; fresh: number; approved: number }) => `${t.open} ${t.open === 1 ? "posting" : "postings"} · ${t.fresh} new · ${t.approved} approved`;

/** Link into Staffing → Applications, filtered to a project, a site or one posting. */
export function applicationsHref(f: { project?: string | null; location?: string | null; posting?: string | null }): string {
  const q = new URLSearchParams();
  if (f.project) q.set("project", f.project);
  if (f.location) q.set("location", f.location);
  if (f.posting) q.set("posting", f.posting);
  const s = q.toString();
  return `/staffing/applications${s ? `?${s}` : ""}`;
}
