import { supabase } from "@/integrations/supabase/client";
import { readDevices } from "@/lib/linkGate";

/** One call to the worker's personal assignment link endpoint. This browser's device keys ride along; the link alone unlocks nothing personal. */
export async function callAssignmentLink(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("assignment-confirm", { body: { ...body, devices: readDevices() } });
  if (error) {
    let payload: any = null;
    try { payload = await (error as any).context?.json?.(); } catch { /* keep default */ }
    throw Object.assign(new Error(payload?.error ?? "unavailable"), { payload });
  }
  return data;
}

/** "Fri, Dec 11 · 0700 CST" in the site's own time zone; null when it cannot be formatted. */
export function siteStamp(at: string | null | undefined, zone: string | null | undefined, lang: "en" | "es"): string | null {
  if (!at || !zone) return null;
  try {
    const d = new Date(at);
    const day = new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric" }).format(d);
    const p = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" }).formatToParts(d);
    const v = (k: string) => p.find((x) => x.type === k)?.value ?? "";
    return `${day} · ${v("hour")}${v("minute")} ${v("timeZoneName")}`;
  } catch { return null; }
}
