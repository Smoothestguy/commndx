// Helpers for public apply links.
//
// - buildApplyUrl: the direct SPA link applicants use (and what QR codes encode).
// - buildApplyShareUrl: routes through the `apply-share` edge function so that
//   link-preview crawlers (SMS/WhatsApp/Facebook/LinkedIn...) get per-job Open
//   Graph tags with Fairfield branding. Humans are redirected to the direct link.
// Every generated link carries ?src= so applications record where they came from.
import { withSource } from "@/lib/applySource";

export function buildApplyUrl(token: string, src?: string): string {
  return withSource(`${window.location.origin}/apply/${token}`, src);
}

export function buildApplyShareUrl(token: string, src?: string): string {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  if (!base) return buildApplyUrl(token, src);
  return withSource(`${base.replace(/\/$/, "")}/functions/v1/apply-share/${token}`, src);
}

/** Tagged links staff paste on job boards. */
export const JOB_BOARD_SOURCES = [
  { src: "facebook", label: "Facebook" },
  { src: "indeed", label: "Indeed" },
  { src: "craigslist", label: "Craigslist" },
  { src: "website", label: "Website" },
] as const;
