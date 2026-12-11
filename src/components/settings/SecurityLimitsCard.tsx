import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useUserRole } from "@/hooks/useUserRole";
import { DEFAULT_LIMITS, LIMIT_MAX, waitText, type Limits } from "@/lib/attemptWords";
import type { Json } from "@/integrations/supabase/types";

const FIELDS: { key: keyof Limits; label: string; help: string }[] = [
  { key: "wrong_tries", label: "Wrong codes before a lock", help: "Per link or phone." },
  { key: "lock_minutes", label: "Lock length (minutes)", help: "Also the wait after too many page opens." },
  { key: "sends_per_hour", label: "Codes per phone per hour", help: "Texts or emails with a code." },
  { key: "sends_per_day", label: "Codes per phone per day", help: "In any 24 hours." },
  { key: "opens_per_hour", label: "Page opens per link per hour", help: "Confirm, arrival and onboarding links. Clock-in is never limited." },
  { key: "checks_per_hour", label: "Contact checks per hour", help: "Per network address or device on the apply page." },
  { key: "alert_locks_per_day", label: "Locks in a day before staff are alerted", help: "Posts “Possible guessing on [name]'s link” in the bell." },
];
const REASONS: Record<string, string> = { wrong_code: "Too many wrong codes", too_many_opens: "Too many page opens" };
const KINDS: Record<string, string> = { confirm: "Confirm / arrival link", onboarding: "Onboarding link", apply: "Apply page code", registration: "Registration code", invite: "Invite link", apply_link: "Texted apply link", quick: "Quick-apply link", profile: "Profile link", edit: "Edit-application link", timesheet: "Timesheet link", document: "Document link" };
const clamp = (key: keyof Limits, v: unknown) => Math.min(LIMIT_MAX[key], Math.max(1, Math.floor(Number(v)) || DEFAULT_LIMITS[key]));
const read = (raw: unknown): Limits => Object.fromEntries(FIELDS.map(({ key }) => [key, clamp(key, (raw as Record<string, unknown> | null)?.[key] ?? DEFAULT_LIMITS[key])])) as Limits;
const maskContact = (c: string | null) => !c ? "—" : /^\d{10}$/.test(c) ? `•••-${c.slice(-4)}` : c;

/** Settings → Security (admins only): the attempt limits for personal links and codes, and the lock log. */
export function SecurityLimitsCard() {
  const { isAdmin } = useUserRole(), qc = useQueryClient();
  const settings = useQuery({ queryKey: ["security-limits"], enabled: isAdmin, queryFn: async () => {
    const r = await supabase.from("security_settings").select("limits").maybeSingle();
    if (r.error) throw r.error;
    return read(r.data?.limits);
  } });
  const locks = useQuery({ queryKey: ["security-locks"], enabled: isAdmin, queryFn: async () => {
    const r = await supabase.from("attempt_locks").select("id, created_at, scope, link_kind, contact, person_name, ip, reason, locked_until, cleared_at, notified_at").order("created_at", { ascending: false }).limit(20);
    if (r.error) throw r.error;
    return r.data ?? [];
  } });
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => { if (settings.data) setDraft(Object.fromEntries(FIELDS.map(({ key }) => [key, String(settings.data[key])]))); }, [settings.data]);
  const invalid = FIELDS.filter(({ key }) => { const n = Number(draft[key]); return !Number.isInteger(n) || n < 1 || n > LIMIT_MAX[key]; }).map((f) => f.key);
  const changed = !!settings.data && FIELDS.some(({ key }) => String(settings.data![key]) !== draft[key]);
  const save = useMutation({
    mutationFn: async (next: Limits) => {
      const { data: { user } } = await supabase.auth.getUser();
      const w = await supabase.from("security_settings").upsert({ id: true, limits: next as unknown as Json, updated_at: new Date().toISOString(), updated_by: user?.id ?? null });
      if (w.error) throw w.error;
      if (user) await supabase.from("audit_logs").insert({ user_id: user.id, user_email: user.email || "unknown", action_type: "security_limits_update", resource_type: "security_settings", metadata: { previous: settings.data, next } as unknown as Json, success: true });
      return next;
    },
    onSuccess: (next) => { qc.setQueryData(["security-limits"], next); toast.success("Limits saved"); },
    onError: (e: Error) => toast.error(e.message || "Could not save the limits"),
  });
  if (!isAdmin) return null;
  const minutes = Number(draft.lock_minutes) || DEFAULT_LIMITS.lock_minutes;
  return (
    <Card data-testid="security-limits-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><ShieldAlert aria-hidden className="h-4 w-4" />Security · Link and code limits</CardTitle>
        <CardDescription>Limits on personal links and codes: arrival and confirm links, onboarding codes, the apply-page code and the contact checker. Signed-in office staff are never limited, and clock-in is never blocked.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {settings.isLoading ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" /> : settings.error ? <p role="alert" className="text-sm text-destructive">Unable to load the limits.</p> : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!invalid.length) save.mutate(Object.fromEntries(FIELDS.map(({ key }) => [key, Number(draft[key])])) as Limits); }}>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {FIELDS.map(({ key, label, help }) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`limit-${key}`}>{label}</Label>
                  <Input id={`limit-${key}`} type="number" inputMode="numeric" min={1} max={LIMIT_MAX[key]} step={1} value={draft[key] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                    aria-invalid={invalid.includes(key)} aria-describedby={`limit-${key}-help`} className="min-h-11 sm:min-h-10" />
                  <p id={`limit-${key}-help`} className={`text-xs ${invalid.includes(key) ? "text-destructive" : "text-muted-foreground"}`}>{invalid.includes(key) ? `Enter a whole number from 1 to ${LIMIT_MAX[key]}.` : `${help} Default ${DEFAULT_LIMITS[key]}.`}</p>
                </div>
              ))}
            </div>
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">What people see</p>
              <p className="mt-1">{waitText("en", minutes)}</p>
              <p className="mt-1">{waitText("es", minutes)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="min-h-11 sm:min-h-10" disabled={!changed || invalid.length > 0 || save.isPending}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save limits</Button>
              <Button type="button" variant="outline" className="min-h-11 sm:min-h-10" disabled={save.isPending} onClick={() => setDraft(Object.fromEntries(FIELDS.map(({ key }) => [key, String(DEFAULT_LIMITS[key])])))}>Use defaults</Button>
            </div>
          </form>
        )}
        <section aria-label="Recent locks" className="space-y-2 border-t pt-4">
          <h3 className="text-sm font-semibold">Recent locks</h3>
          {locks.isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Loading" /> : locks.error ? <p role="alert" className="text-sm text-destructive">Unable to load the lock log.</p>
            : !locks.data?.length ? <p className="text-sm text-muted-foreground">No link or phone has been locked.</p> : (
              <ul className="divide-y text-sm" data-testid="security-locks">
                {locks.data.map((l) => (
                  <li key={l.id} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                    <span className="min-w-0 break-words"><span className="font-medium">{l.person_name || "Unknown person"}</span> · {KINDS[l.link_kind ?? ""] ?? (l.link_kind || "Link")} · {maskContact(l.contact)} · {REASONS[l.reason] ?? l.reason}{l.notified_at ? " · staff alerted" : ""}{l.cleared_at ? " · cleared by a correct code" : ""}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{new Date(l.created_at).toLocaleString()} · {l.ip || "address unknown"}</span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </CardContent>
    </Card>
  );
}
