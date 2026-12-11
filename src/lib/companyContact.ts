// The one contact number on public and worker-facing pages: the company's text line (the Twilio number the
// app texts from), never anyone's personal phone. The value below is the build-time default so pages work
// offline; `public-config` (number only, no credentials) refreshes it once a day in case the line changes.
// The line has no voice routing, so every link opens the phone's texting app (sms:), not the dialer.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const COMPANY_TEXT_E164 = "+18555015395";
const KEY = "frg-company-contact";
const DAY_MS = 86400_000;

export type CompanyContact = { phone: string; voice: boolean };
const valid = (p: unknown): p is string => typeof p === "string" && /^\+1\d{10}$/.test(p);

/** "+18555015395" -> "(855) 501-5395" */
export function formatCompanyPhone(e164: string): string {
  const d = e164.replace(/\D/g, "").slice(-10);
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}
/** Opens the texting app on iPhone and Android; `?&body=` is the form both accept. */
export function smsHref(e164: string, body?: string): string {
  return body ? `sms:${e164}?&body=${encodeURIComponent(body)}` : `sms:${e164}`;
}

function cached(): (CompanyContact & { at: number }) | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && valid(v.phone) ? { phone: v.phone, voice: v.voice === true, at: Number(v.at) || 0 } : null;
  } catch { return null; }
}
let pending: Promise<CompanyContact | null> | null = null;
function refresh(): Promise<CompanyContact | null> {
  pending ??= supabase.functions.invoke("public-config", { method: "GET" }).then(({ data }) => {
    if (!valid(data?.phone)) return null;
    const c = { phone: data.phone as string, voice: data.voice === true };
    try { localStorage.setItem(KEY, JSON.stringify({ ...c, at: Date.now() })); } catch { /* shown from memory only */ }
    return c;
  }).catch(() => null);
  return pending;
}

export function useCompanyContact() {
  const [c, setC] = useState<CompanyContact>(() => cached() ?? { phone: COMPANY_TEXT_E164, voice: false });
  useEffect(() => {
    const have = cached();
    if ((have && Date.now() - have.at < DAY_MS) || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
    let live = true;
    void refresh().then((v) => { if (live && v) setC(v); });
    return () => { live = false; };
  }, []);
  return { ...c, display: formatCompanyPhone(c.phone), sms: (body?: string) => smsHref(c.phone, body) };
}
