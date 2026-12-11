// Where an applicant came from. The apply page reads ?src= and ?ref= once, keeps them for the whole
// form session (a refresh must not lose them) and sends them with the submission. The server decides
// the stored value: unrecognised sources become "other", a missing one stays "unknown".
export const APPLY_SOURCE_LABELS: Record<string, string> = {
  qr: "QR code",
  direct: "Direct link",
  sms_invite: "Text invite",
  recall: "Recall",
  nearby: "Invite nearby",
  past_workers: "Past workers invite",
  facebook: "Facebook",
  indeed: "Indeed",
  craigslist: "Craigslist",
  referral: "Referral",
  website: "Website",
  agency: "Agency link",
  jobs_text: "Texted JOBS",
  shared_invite: "Shared invite (referral)",
  other: "Other",
  unknown: "Unknown",
};
export const sourceLabel = (s?: string | null) => APPLY_SOURCE_LABELS[s || "unknown"] ?? "Other";

export interface ApplyAttribution { src?: string; ref?: string }

const cleanSrc = (v: string | null) => (v ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30) || undefined;
const cleanRef = (v: string | null) => (v ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || undefined;

type Store = Pick<Storage, "getItem" | "setItem">;

/** First touch wins within a session: stored values are kept, missing ones are filled from the URL. */
export function captureAttribution(token: string, params: URLSearchParams, store?: Store): ApplyAttribution {
  const key = `apply_attr:${token}`;
  let saved: ApplyAttribution = {};
  try { saved = JSON.parse((store ?? sessionStorage).getItem(key) || "{}") || {}; } catch { saved = {}; }
  const next: ApplyAttribution = { src: saved.src ?? cleanSrc(params.get("src")), ref: saved.ref ?? cleanRef(params.get("ref")) };
  try { (store ?? sessionStorage).setItem(key, JSON.stringify(next)); } catch { /* storage unavailable: URL values still apply */ }
  return next;
}

/** Adds ?src= (and optionally ?ref=) to an apply link. */
export function withSource(url: string, src?: string | null, ref?: string | null): string {
  if (!src && !ref) return url;
  const [base, hash = ""] = url.split("#");
  const q = [src ? `src=${encodeURIComponent(src)}` : "", ref ? `ref=${encodeURIComponent(ref)}` : ""].filter(Boolean).join("&");
  return `${base}${base.includes("?") ? "&" : "?"}${q}${hash ? `#${hash}` : ""}`;
}
