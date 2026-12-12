import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLocationAssignments, useLocationPending, useSiteShifts, type LocationAssignment } from "@/integrations/supabase/hooks/useLocationStaffing";
import { useCheckinRows, type CheckinRow } from "@/components/project-hub/CheckinPanel";
import { useArrivalRows, type ArrivalPanelRow } from "@/components/project-hub/ArrivalPanel";
import { useCheckinOn } from "@/components/project-hub/QuietTextMenuItem";
import { useAssignmentConfirmations } from "@/hooks/useAssignmentConfirmations";
import { useProjectAgencies } from "@/hooks/useProjectAgencies";
import { usePersonKinds, agencyLabel } from "@/lib/personKind";
import { ONBOARDING_LABEL } from "@/lib/applicationTabs";
import { crewOf, type CrewKey } from "@/lib/shiftCrew";
import { localDay } from "@/lib/signinSheets";
import { locationTimeIso } from "@/lib/manualTime";
import { arrivalStatus, type ArrivalKey } from "../../supabase/functions/_shared/arrival";
import { MISSING_PHOTO, NEEDS_FACE_CONSENT, hasRealPhoto, needsFaceConsent } from "@/lib/agencyGaps";
import { hoursSoFar, lastText, rosterRowStatus, type LastText, type RosterFacts, type RosterStatus } from "@/lib/rosterTable";

const db = supabase as any;
type Stay = { id: string; in_at: string; out_at: string | null; hours: number | null; late: number };
type Extra = { id: string; phone?: string | null; photo_url?: string | null; biometric_consent_at?: string | null; onboarding_status?: string | null; onboarding_completed_at?: string | null; shirt_size?: string | null; boot_size?: string | null; notes?: string | null };

export type RosterRow = RosterFacts & {
  /** Person id: the table's row id. */
  id: string; name: string; photo: string | null; role: string;
  assignment: LocationAssignment | null; pendingId: string | null; demobilized: boolean;
  reportAt: string | null; status: RosterStatus;
  checkinRow: CheckinRow | null; arrival: ArrivalPanelRow | null; arrivalKey: ArrivalKey | null; arrivalLabel: string;
  stays: Stay[]; hours: number; lateMinutes: number;
  onboardingLabel: string; text: LastText; textKind: string | null;
  phone: string | null; employer: string; nonBillable: boolean; days: number;
  shirt: string; boot: string; assignedAt: string | null; commute: number | null; emergency: boolean | null; notes: string;
};

/**
 * Everything the site roster table shows, one row per person: the active roster, people pending onboarding, and people
 * the first-day check-in took off the roster in the last 3 days (so "Wants back in" can be approved from the table).
 * Read-only; office-only details (phone, onboarding, notes) load only for admins and managers.
 */
export function useSiteRoster({ locationId, projectId, timezone, mobeDate, canWrite }: { locationId: string; projectId?: string; timezone?: string | null; mobeDate?: string | null; canWrite: boolean }) {
  const tz = timezone || "America/Chicago";
  const today = localDay(new Date().toISOString(), tz);
  const asg = useLocationAssignments(locationId);
  const pending = useLocationPending(locationId);
  const checkinOn = useCheckinOn(locationId);
  const checkins = useCheckinRows(locationId, checkinOn.data === true);
  const arrivals = useArrivalRows(locationId);
  const confirmations = useAssignmentConfirmations(locationId);
  const shifts = useSiteShifts(locationId);
  const agencies = useProjectAgencies(projectId || "");
  const kinds = usePersonKinds().data;

  const ids = useMemo(() => [...new Set([...(asg.data ?? []).map((a) => a.personnel_id), ...(pending.data ?? []).map((p) => p.personnel_id),
    ...(checkins.data ?? []).filter((c) => c.status === "unassigned_no_checkin" || c.status === "cant_make_it").map((c) => c.personnel_id)])].sort(), [asg.data, pending.data, checkins.data]);

  const stays = useQuery({
    queryKey: ["visits-window", "site-roster-today", locationId, today], refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("personnel_location_trail").select("visit_personnel_id,personnel_id,in_at,out_at,hours").eq("location_id", locationId).gte("in_at", new Date(Date.now() - 36 * 3600e3).toISOString());
      if (error) throw error;
      const rows = (data ?? []).filter((r) => r.personnel_id && r.in_at && (localDay(r.in_at, tz) === today || !r.out_at));
      const vp = rows.map((r) => r.visit_personnel_id).filter(Boolean) as string[];
      const meta = vp.length ? await supabase.from("visit_personnel").select("id,late_minutes").in("id", vp) : { data: [] as { id: string; late_minutes: number | null }[] };
      const late = new Map((meta.data ?? []).map((m) => [m.id, m.late_minutes ?? 0]));
      const by: Record<string, Stay[]> = {};
      for (const r of rows) (by[r.personnel_id as string] ??= []).push({ id: r.visit_personnel_id ?? "", in_at: r.in_at as string, out_at: r.out_at, hours: r.hours, late: late.get(r.visit_personnel_id ?? "") ?? 0 });
      for (const k of Object.keys(by)) by[k].sort((a, b) => a.in_at.localeCompare(b.in_at));
      return by;
    },
  });
  const days = useQuery({
    queryKey: ["site-roster-days", locationId], staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("personnel_location_trail").select("personnel_id,in_at").eq("location_id", locationId).order("in_at", { ascending: false }).limit(5000);
      if (error) throw error;
      const by: Record<string, Set<string>> = {};
      for (const r of data ?? []) if (r.personnel_id && r.in_at) (by[r.personnel_id] ??= new Set()).add(localDay(r.in_at, tz));
      return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.size])) as Record<string, number>;
    },
  });
  const messages = useQuery({
    queryKey: ["site-texts", "roster-last", locationId], enabled: canWrite, refetchInterval: 120_000,
    queryFn: async () => {
      const { data, error } = await db.from("worker_messages").select("personnel_id,kind,channel,status,created_at,status_at").eq("location_id", locationId).eq("channel", "sms").order("created_at", { ascending: false }).limit(1000);
      if (error) throw error;
      const by: Record<string, { kind: string; status: string; created_at: string; status_at: string | null }> = {};
      for (const m of data ?? []) if (m.personnel_id && !by[m.personnel_id]) by[m.personnel_id] = m;
      return by;
    },
  });
  const extras = useQuery({
    queryKey: ["site-roster-people", locationId, canWrite, ids], enabled: ids.length > 0,
    queryFn: async () => {
      // Office-only fields come from the personnel record (admins and managers); everyone else gets the name-and-photo directory.
      const r = canWrite ? await db.from("personnel").select("id,phone,photo_url,biometric_consent_at,onboarding_status,onboarding_completed_at,shirt_size,boot_size,notes").in("id", ids)
        : await db.from("personnel_directory").select("id,photo_url").in("id", ids);
      if (r.error) throw r.error;
      return Object.fromEntries(((r.data ?? []) as Extra[]).map((p) => [p.id, p])) as Record<string, Extra>;
    },
  });
  // Yes/no only: the contacts themselves are never read here.
  const emergency = useQuery({
    queryKey: ["site-roster-emergency", locationId, ids], enabled: canWrite && ids.length > 0, staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.from("personnel_registrations").select("personnel_id").in("personnel_id", ids).not("emergency_contacts", "is", null).neq("emergency_contacts", "[]");
      if (error) throw error;
      return new Set(((data ?? []) as { personnel_id: string }[]).map((r) => r.personnel_id));
    },
  });

  const rows = useMemo<RosterRow[]>(() => {
    const now = Date.now();
    const options = shifts.data ?? [];
    const startOf = (crew: CrewKey) => options.find((s) => s.key === (crew === "night" ? "night" : "day"))?.start?.slice(0, 5);
    const checkinOf = new Map<string, CheckinRow>();
    for (const c of checkins.data ?? []) checkinOf.set(c.personnel_id, c); // ordered by start: the latest wins
    const arrivalOf = new Map<string, ArrivalPanelRow>();
    for (const a of arrivals.data ?? []) arrivalOf.set(a.personnel_id, a);
    // A contractor paid under their own name is FRG contract labor, not an agency.
    const employerOf = (id: string, name: string) => { const v = (agencies.employerName(id) || agencyLabel(kinds?.[id]) || agencies.agencyName(id) || "FRG").replace(/ \(customer\)$/, ""); const words = name.toLowerCase().split(/\s+/).filter(Boolean), vendor = v.toLowerCase(); return words.length > 1 && words.every((w) => vendor.includes(w)) ? "FRG" : v; };
    const build = (id: string, o: { name: string; role: string | null; assignment: LocationAssignment | null; pendingId: string | null; stage?: string }): RosterRow => {
      const a = o.assignment, ck = checkinOf.get(id) ?? null, arr = arrivalOf.get(id) ?? null, c = confirmations.data?.[id], x = extras.data?.[id];
      const onRoster = !!a || !!o.pendingId, demobilized = !!a?.demobilized, isPending = !!o.pendingId;
      const crew = crewOf(a?.shift_choice ?? c?.shift_choice);
      const mine = stays.data?.[id] ?? [];
      const reportDay = a?.report_date ?? mobeDate ?? null, start = startOf(crew);
      const reportAt = arr?.report_at ?? ck?.start_at ?? c?.report_at ?? (reportDay && start ? locationTimeIso(reportDay, start, tz) : null);
      const arrState = arr ? arrivalStatus(arr, tz, now) : null;
      const lateMinutes = Math.max(0, ...mine.map((s) => s.late));
      const status = rosterRowStatus({ onRoster, demobilized, pending: isPending, stayToday: mine.length > 0, checkin: ck?.status ?? null });
      // Agency workers are not FRG employees: FRG onboarding never counts for them, only a missing photo does.
      const agency = kinds?.[id]?.kind === "agency";
      // A photo without the face-photo consent is flagged the same way; it never blocks a badge.
      const faceConsent = !!x && "onboarding_status" in x && needsFaceConsent({ agency, photoUrl: x.photo_url, consentAt: x.biometric_consent_at });
      const done = agency ? (x && "onboarding_status" in x && (!hasRealPhoto(x.photo_url) || faceConsent) ? false : null) : x && "onboarding_status" in x ? !!x.onboarding_completed_at || x.onboarding_status === "completed" : null;
      const msg = messages.data?.[id];
      const text = lastText(c, msg);
      const due = !!reportAt && Date.parse(reportAt) <= now && localDay(reportAt, tz) === today;
      return {
        id, name: o.name, photo: x?.photo_url ?? null, role: o.role || "", assignment: a, pendingId: o.pendingId, demobilized,
        onRoster: onRoster && !demobilized, pending: isPending, crew, reportAt, status, checkin: ck?.status ?? null, checkinRow: ck,
        arrival: arr, arrivalKey: arrState?.key ?? null, arrivalLabel: arrState?.label ?? "",
        stays: mine, stayToday: mine.length > 0, hours: hoursSoFar(mine, now), lateMinutes,
        late: lateMinutes > 0 || arrState?.key === "late", notArrived: due && !arr?.arrived_at && !mine.length,
        onboardingDone: agency ? done : isPending ? false : done, onboardingLabel: agency ? (faceConsent ? NEEDS_FACE_CONSENT : done === false ? MISSING_PHOTO : "") : isPending ? (ONBOARDING_LABEL[o.stage as keyof typeof ONBOARDING_LABEL] ?? "Onboarding incomplete").replace(/^Onboarding /, "").replace(/^./, (ch) => ch.toUpperCase()) : done == null ? "" : done ? "Done" : "Incomplete",
        wantsBack: ck?.status === "unassigned_no_checkin" && !!ck.reinstate_requested_at, callList: ck?.status === "booked" && !!ck.call_list_at, needsReview: !!arr?.needs_review,
        text, textKind: msg?.kind ?? null, textFailed: text?.label === "Failed",
        phone: x?.phone ?? null, phoneMissing: canWrite && !!x && !x.phone, employer: employerOf(id, o.name), nonBillable: !!agencies.nonBillableByPerson[id], days: days.data?.[id] ?? 0,
        shirt: x?.shirt_size ?? "", boot: x?.boot_size ?? "", assignedAt: a?.assigned_at ?? null, commute: a?.commute_minutes ?? null, emergency: emergency.data ? emergency.data.has(id) : null, notes: x?.notes ?? "",
      };
    };
    const nameOf = (p?: { first_name: string | null; last_name: string | null } | null) => [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "Unnamed";
    const out: RosterRow[] = [], seen = new Set<string>();
    for (const a of asg.data ?? []) { if (seen.has(a.personnel_id)) continue; seen.add(a.personnel_id); out.push(build(a.personnel_id, { name: nameOf(a.personnel), role: a.role_label, assignment: a, pendingId: null })); }
    for (const p of pending.data ?? []) { if (seen.has(p.personnel_id)) continue; seen.add(p.personnel_id); out.push(build(p.personnel_id, { name: p.name, role: p.role_label, assignment: null, pendingId: p.id, stage: p.stage })); }
    for (const c of checkinOf.values()) { if (seen.has(c.personnel_id) || (c.status !== "unassigned_no_checkin" && c.status !== "cant_make_it")) continue; seen.add(c.personnel_id); out.push(build(c.personnel_id, { name: nameOf(c.personnel), role: null, assignment: null, pendingId: null })); }
    return out.sort((a, b) => Number(!a.onRoster) - Number(!b.onRoster) || a.name.localeCompare(b.name));
  }, [asg.data, pending.data, checkins.data, arrivals.data, confirmations.data, stays.data, days.data, messages.data, extras.data, emergency.data, shifts.data, agencies.data, kinds, mobeDate, tz, today, canWrite]);

  return { rows, tz, today, shifts: shifts.data ?? [], checkinOn: checkinOn.data === true, isLoading: asg.isLoading, isError: asg.isError,
    refetchToday: () => { void stays.refetch(); void days.refetch(); } };
}
