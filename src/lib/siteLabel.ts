export interface CardSite { assignment_id: string; location_id: string; name: string; status: "active" | "pending" | string; project_id?: string | null }

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** "5052 · Palm Beach-Traffic Barrier": the site number found in the site name, then a short name. Sites without a number show the name alone. */
export function siteLabel(name: string | null | undefined, max = 30): string {
  const clean = (name ?? "").trim();
  const number = clean.match(/(?<!\d)\d{4,5}(?!\d)/)?.[0];
  if (!number) return shorten(clean, max) || "Site";
  const rest = clean.replace(new RegExp(`\\s*[-–#·]*\\s*${number}\\s*[-–·]*\\s*`), " - ").replace(/^[\s\-–·#]+|[\s\-–·#]+$/g, "");
  return rest ? `${number} · ${shorten(rest, max)}` : number;
}

/** Chips for one card: the first `max` sites (active before pending, as the server orders them) and how many more there are. */
export function siteChips(sites: CardSite[] | null | undefined, max = 2) {
  const all = sites ?? [];
  return {
    shown: all.slice(0, max).map((s) => ({ key: s.assignment_id, label: `${siteLabel(s.name)}${s.status === "pending" ? " (pending)" : ""}`, pending: s.status === "pending" })),
    more: Math.max(0, all.length - max),
  };
}
