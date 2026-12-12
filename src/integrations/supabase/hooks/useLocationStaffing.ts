import { friendlyTimeError } from '@/lib/stayDeletion';
import { saveManualRequirements } from '@/lib/manualRequirementSave';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { onboardingStage, type OnboardingStage } from "@/lib/applicationTabs";
import { shiftOptions } from "../../../../supabase/functions/_shared/assignmentConfirm";

export interface LocationRequirement {
  id: string;
  location_id: string;
  role_label: string;
  headcount_needed: number;
  bill_rate: number | null;
  notes: string | null;
}

export interface LocationAssignment {
  /** Day or night crew: set by staff on the roster, or picked by the worker on their assignment page while it was not set. */
  shift_choice?: "day" | "night" | null;
  /** The person's own report date; the site start date applies when empty. */
  report_date?: string | null;
  /** Staff choice: the leave-by text may reach this person during quiet hours. */
  quiet_text_override?: boolean;
  /** Drive time in minutes from the person's own commute record; office staff only. */
  commute_minutes?: number | null;
  id: string;
  location_id: string;
  personnel_id: string;
  role_label: string | null;
  status: string;
  assigned_at: string | null;
  mission_day?: string | null;
  mission_note?: string | null;
  /** Unassigned from project (lifecycle status "demobilized" in the data): assignment and history stay, but not counted as staffed. */
  demobilized?: boolean;
  personnel: { first_name: string | null; last_name: string | null; status: string | null; phone: string | null } | null;
}

export interface LocationStaffingSummary {
  needed: number;
  assigned: number;
  /** Approved for this site, onboarding not finished: shown next to staffed, never counted in it. */
  pending: number;
  byRole: Record<string, { needed: number; assigned: number; pending: number; rate: number | null }>;
}

const db = supabase as any;

/** Demobilized pairs "personnel_id:project_id" — a demobilization only applies to the project it was recorded for,
 *  so the same person/site under another project never inherits it. */
export async function fetchDemobilizedKeys(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from("personnel_current_status").select("personnel_id,project_id").eq("status", "demobilized").in("personnel_id", ids.slice(i, i + 300));
    if (error) throw error;
    for (const r of data ?? []) if (r.project_id) out.add(`${r.personnel_id}:${r.project_id}`);
  }
  return out;
}
/** location_id -> project_id, so every roster lookup is scoped by project + location id (never name/address). */
export async function fetchLocationProjects(locationIds: string[]): Promise<Record<string, string>> {
  if (!locationIds.length) return {};
  const { data, error } = await db.from("project_locations").select("id,project_id").in("id", locationIds);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((l: any) => [l.id, l.project_id]));
}
export async function demobilizedFilter(rows: { personnel_id: string; location_id: string }[]) {
  const [keys, projects] = await Promise.all([fetchDemobilizedKeys([...new Set(rows.map(r => r.personnel_id))]), fetchLocationProjects([...new Set(rows.map(r => r.location_id))])]);
  return (r: { personnel_id: string; location_id: string }) => keys.has(`${r.personnel_id}:${projects[r.location_id]}`);
}

const reqKey = (id?: string) => ["location-requirements", id];
const asgKey = (id?: string) => ["location-assignments", id];

function useInvalidate() {
  const qc = useQueryClient();
  return (locationId: string) => {
    qc.invalidateQueries({ queryKey: reqKey(locationId) });
    qc.invalidateQueries({ queryKey: asgKey(locationId) });
    qc.invalidateQueries({ queryKey: ["location-staffing-summary"] });
    for (const key of ["location-authorization", "location-task-orders", "location-task-orders-asof", "customer-project-counts", "deployment-alerts", "asset-assignments", "location-roster-assets", "personnel-with-assets", "portal-assigned-assets", "portal-project-assets"]) qc.invalidateQueries({ queryKey: [key] });
  };
}

export function useLocationRequirements(locationId?: string) {
  return useQuery({
    queryKey: reqKey(locationId),
    enabled: !!locationId,
    queryFn: async () => {
      const { data, error } = await db.from("location_requirements").select("*")
        .eq("location_id", locationId).order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as LocationRequirement[];
    },
  });
}

export function useAddLocationRequirement() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (input: { location_id: string; role_label: string; headcount_needed: number; bill_rate?: number | null; notes?: string | null }) => {
      const {data:current,error}=await supabase.from("location_requirements").select("*").eq("location_id",input.location_id);if(error)throw error;
      await saveManualRequirements(input.location_id,[...current??[],input],current??[]);
      return input.location_id;
    },
    onSuccess: inv,
    onError: (e: any) => toast.error(e?.message ?? "Failed to add requirement"),
  });
}

export function useUpdateLocationRequirement() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, location_id, ...rest }: Partial<LocationRequirement> & { id: string; location_id: string }) => {
      const {data:current,error}=await supabase.from("location_requirements").select("*").eq("location_id",location_id);if(error)throw error;
      await saveManualRequirements(location_id,(current??[]).map(r=>r.id===id?{...r,...rest}:r),current??[]);
      return location_id;
    },
    onSuccess: inv,
    onError: (e: any) => toast.error(e?.message ?? "Failed to update requirement"),
  });
}

export function useDeleteLocationRequirement() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, location_id }: { id: string; location_id: string }) => {
      const {data:current,error}=await supabase.from("location_requirements").select("*").eq("location_id",location_id);if(error)throw error;
      await saveManualRequirements(location_id,(current??[]).filter(r=>r.id!==id),current??[]);
      return location_id;
    },
    onSuccess: inv,
    onError: (e: any) => toast.error(e?.message ?? "Failed to delete requirement"),
  });
}

export function useLocationAssignments(locationId?: string) {
  return useQuery({
    queryKey: asgKey(locationId),
    enabled: !!locationId,
    queryFn: async () => {
      const { data, error } = await db.from("location_assignments")
        .select("id, location_id, personnel_id, role_label, status, assigned_at, mission_day, mission_note, shift_choice, report_date, quiet_text_override, commute_minutes")
        .eq("location_id", locationId).eq("status", "active").order("assigned_at", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as Omit<LocationAssignment, "personnel">[];
      // Names via personnel_directory (readable by all staff; personnel is admin/manager-only)
      const ids = [...new Set(rows.map((r) => r.personnel_id))];
      let names: Record<string, { first_name: string | null; last_name: string | null }> = {};
      if (ids.length) {
        const { data: dir, error: dErr } = await db.from("personnel_directory")
          .select("id, first_name, last_name").in("id", ids);
        if (dErr) throw dErr;
        for (const r of dir ?? []) names[r.id] = { first_name: r.first_name, last_name: r.last_name };
      }
      const isDemob = await demobilizedFilter(rows);
      return rows.map((r) => ({ ...r, demobilized: isDemob(r), personnel: names[r.personnel_id] ?? null })) as LocationAssignment[];
    },
  });
}

export interface PendingAssignment {
  id: string; location_id: string; personnel_id: string; role_label: string | null; source_application_id: string | null; created_at: string | null;
  name: string; stage: OnboardingStage;
}

/** People approved for this site whose onboarding is not finished. They are on no list, count or text until it is. */
export function useLocationPending(locationId?: string) {
  return useQuery({
    queryKey: [...asgKey(locationId), "pending"],
    enabled: !!locationId,
    queryFn: async () => {
      const { data, error } = await db.from("location_assignments")
        .select("id, location_id, personnel_id, role_label, source_application_id, created_at")
        .eq("location_id", locationId).eq("status", "pending").order("created_at", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as Omit<PendingAssignment, "name" | "stage">[];
      const ids = [...new Set(rows.map((r) => r.personnel_id))];
      if (!ids.length) return [] as PendingAssignment[];
      const [dir, links] = await Promise.all([
        db.from("personnel_directory").select("id, first_name, last_name").in("id", ids),
        db.from("personnel_onboarding_tokens").select("personnel_id, first_opened_at, used_at, revoked_at").in("personnel_id", ids),
      ]);
      if (dir.error) throw dir.error;
      // Onboarding progress needs the worker record, which only managers can read; others see the plain "not sent" label.
      const workers = await db.from("personnel").select("id, onboarding_status, onboarding_completed_at").in("id", ids);
      const names: Record<string, string> = Object.fromEntries((dir.data ?? []).map((p: any) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(" ")]));
      const byPerson = new Map<string, any[]>();
      for (const t of links.data ?? []) byPerson.set(t.personnel_id, [...(byPerson.get(t.personnel_id) ?? []), t]);
      const worker = new Map<string, any>((workers.data ?? []).map((w: any) => [w.id, w]));
      return rows.map((r) => ({ ...r, name: names[r.personnel_id] || "Unknown", stage: onboardingStage(worker.get(r.personnel_id) ?? {}, byPerson.get(r.personnel_id) ?? []) })) as PendingAssignment[];
    },
  });
}

/** Staff decision on a pending person: put them on the roster now (onboarding still open) or take them off this site. */
export function useResolvePending() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, location_id, action }: { id: string; location_id: string; action: "activate" | "remove" }) => {
      const { data: { user } } = await supabase.auth.getUser();
      const values = action === "activate"
        ? { status: "active", unassigned_at: null, assigned_at: new Date().toISOString(), assigned_by: user?.id ?? null }
        : { status: "unassigned" };
      const { error } = await db.from("location_assignments").update(values).eq("id", id).eq("status", "pending");
      if (error) throw error;
      return { location_id, action };
    },
    onSuccess: ({ location_id, action }) => { inv(location_id); toast.success(action === "activate" ? "On the roster now" : "Removed from this site"); },
    onError: (e: any) => toast.error(/Demobilization required/.test(e?.message ?? "") ? "This position is full at this site. Free a slot or raise the task order first." : e?.message ?? "Could not update"),
  });
}

export function useAssignmentRolePeriods(assignmentIds: string[]) {
  const ids = [...new Set(assignmentIds)].sort();
  return useQuery({
    queryKey: ["assignment-role-periods", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("location_assignment_roles").select("assignment_id,role_label,effective_from").in("assignment_id", ids);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Dated role change: appends a history period; the stored current label only moves when the change is already in effect. */
export function useChangeAssignmentRole() {
  const inv = useInvalidate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assignment, role_label, effective_from }: { assignment: { id: string; location_id: string; role_label: string | null; assigned_at: string | null }; role_label: string | null; effective_from: string }) => {
      const { data: { user } } = await supabase.auth.getUser();
      const existing = await supabase.from("location_assignment_roles").select("id").eq("assignment_id", assignment.id).limit(1);
      if (existing.error) throw existing.error;
      if (!existing.data?.length) {
        const base = await supabase.from("location_assignment_roles").insert({ assignment_id: assignment.id, role_label: assignment.role_label, effective_from: "1970-01-01T00:00:00Z", set_by: user?.id ?? null });
        if (base.error) throw base.error;
      }
      const ins = await supabase.from("location_assignment_roles").insert({ assignment_id: assignment.id, role_label, effective_from, set_by: user?.id ?? null });
      if (ins.error) throw ins.error;
      if (Date.parse(effective_from) <= Date.now()) {
        const { error } = await db.from("location_assignments").update({ role_label }).eq("id", assignment.id);
        if (error) throw error;
      }
      return assignment.location_id;
    },
    onSuccess: (lid) => { inv(lid); qc.invalidateQueries({ queryKey: ["assignment-role-periods"] }); toast.success("Role changed"); },
    onError: (e: any) => toast.error(e?.message ?? "Failed to change role"),
  });
}

/** Mark a person as sent on an off-site mission for one location-local day (null clears). */
export function useSetMission() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, location_id, day, note }: { id: string; location_id: string; day: string | null; note: string | null }) => {
      const { error } = await db.from("location_assignments").update({ mission_day: day, mission_note: day ? note : null }).eq("id", id);
      if (error) throw error;
      return location_id;
    },
    onSuccess: inv,
    onError: (e: any) => toast.error(e?.message ?? "Failed to save mission"),
  });
}

/** The site's own shifts (location times first, then the project's). Night exists only when its start time is set. */
export function useSiteShifts(locationId?: string) {
  return useQuery({
    queryKey: ["site-shifts", locationId], enabled: !!locationId, staleTime: 30_000,
    queryFn: async () => {
      const cols = "day_shift_start,night_shift_start,day_shift_end,night_shift_end";
      const { data: l, error } = await db.from("project_locations").select(`${cols},project_id`).eq("id", locationId).maybeSingle();
      if (error) throw error;
      if (!l) return [];
      const { data: p, error: pErr } = await db.from("projects").select(cols).eq("id", l.project_id).maybeSingle();
      if (pErr) throw pErr;
      return shiftOptions(l, p ?? {});
    },
  });
}

/** Staff set Day or Night for one or many roster entries. Admin/manager only (checked on the server), logged, never texts anyone. */
export function useSetShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ location_id, ids, shift }: { location_id: string; ids: string[]; shift: "day" | "night" }) => {
      const { data, error } = await db.rpc("set_assignment_shift", { p_location: location_id, p_assignments: ids, p_shift: shift });
      if (error) throw error;
      return { changed: (data as number) ?? 0, shift };
    },
    onSuccess: ({ changed, shift }, v) => {
      qc.invalidateQueries({ queryKey: asgKey(v.location_id) });
      for (const key of ["assignment-confirmations", "project-people", "checkin-panel", "arrival-panel"]) qc.invalidateQueries({ queryKey: [key] });
      toast.success(changed ? `${shift === "night" ? "Night" : "Day"} shift set for ${changed === 1 ? "1 person" : `${changed} people`}. No text was sent.` : "Already on that shift.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not set the shift"),
  });
}

export function useAssignPersonnel() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ location_id, personnel_ids, role_label }: { location_id: string; personnel_ids: string[]; role_label?: string | null }) => {
      const { data: { user } } = await supabase.auth.getUser();
      let dupes = 0;
      for (const pid of personnel_ids) {
        const previous = await db.from('location_assignments').select('id,status').eq('location_id',location_id).eq('personnel_id',pid).maybeSingle();
        if(previous.error)throw previous.error;
        if(previous.data){
          if(previous.data.status==='active'){dupes++;continue;}
          const restored=await db.from('location_assignments').update({status:'active',unassigned_at:null,assigned_at:new Date().toISOString(),assigned_by:user?.id??null,role_label:role_label||null}).eq('id',previous.data.id);
          if(restored.error)throw restored.error;
          continue;
        }
        const { error } = await db.from("location_assignments").insert({
          location_id, personnel_id: pid, role_label: role_label || null, assigned_by: user?.id ?? null,
        });
        if (error) {
          if (error.code === "23505") { dupes++; continue; }
          throw error;
        }
      }
      return { location_id, count: personnel_ids.length - dupes, dupes };
    },
    onSuccess: ({ location_id, count, dupes }) => {
      inv(location_id);
      if (dupes) toast.warning("Already assigned");
      if (count) toast.success(`Assigned ${count}`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to assign"),
  });
}

/** Change role on an existing assignment; optimistic across all cached assignment lists. */
export function useUpdateAssignmentRole() {
  const qc = useQueryClient();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, role_label }: { id: string; location_id: string; role_label: string | null }) => {
      const { error } = await db.from("location_assignments").update({ role_label }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, location_id, role_label }) => {
      const keys = [asgKey(location_id), ["location-staffing-summary", "assignments"]];
      await Promise.all(keys.map((k) => qc.cancelQueries({ queryKey: k })));
      const snaps = keys.flatMap((k) => qc.getQueriesData<any[]>({ queryKey: k }));
      for (const [k, d] of snaps) if (Array.isArray(d)) qc.setQueryData(k, d.map((a: any) => (a.id === id ? { ...a, role_label } : a)));
      return { snaps };
    },
    onError: (e: any, _v, ctx) => { ctx?.snaps.forEach(([k, d]) => qc.setQueryData(k, d)); toast.error(e?.message ?? "Failed to update role"); },
    onSettled: (_d, _e, v) => inv(v.location_id),
  });
}

export function useUnassignPersonnel() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, location_id }: { id: string; location_id: string }) => {
      const { error } = await db.from("location_assignments").update({status:'unassigned',unassigned_at:new Date().toISOString()}).eq("id", id);
      if (error) throw error;
      return location_id;
    },
    onSuccess: (lid) => { inv(lid); toast.success("Unassigned"); },
    onError: (e: any) => toast.error(e?.message ?? "Failed to unassign"),
  });
}

/** Effective-dated removal: the person stays on the roster through `endAt` (exclusive), history untouched. */
export function useEndAssignment() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, location_id, endAt }: { id: string; location_id: string; endAt: string }) => {
      const { error } = await db.from("location_assignments").update({ status: 'unassigned', unassigned_at: endAt }).eq("id", id);
      if (error) throw error;
      return location_id;
    },
    onSuccess: (lid) => { inv(lid); toast.success("Removed from site"); },
    onError: (e: any) => toast.error(friendlyTimeError(e)),
  });
}

export function useLocationStaffingSummary(locationIds: string[]) {
  const ids = [...locationIds].sort();
  return useQuery({
    queryKey: ["location-staffing-summary", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const [r, a] = await Promise.all([
        db.from("location_requirements").select("location_id, role_label, headcount_needed, bill_rate").in("location_id", ids),
        db.from("location_assignments").select("location_id, role_label, personnel_id, status").in("status", ["active", "pending"]).in("location_id", ids),
      ]);
      if (r.error) throw r.error;
      if (a.error) throw a.error;
      const isDemob = await demobilizedFilter(a.data ?? []);
      const out: Record<string, LocationStaffingSummary> = {};
      const get = (id: string) => (out[id] ??= { needed: 0, assigned: 0, pending: 0, byRole: {} });
      for (const row of r.data ?? []) {
        const s = get(row.location_id);
        const n = Number(row.headcount_needed) || 0;
        s.needed += n;
        const b = (s.byRole[row.role_label] ??= { needed: 0, assigned: 0, pending: 0, rate: null });
        b.needed += n;
        if (row.bill_rate != null && b.rate == null) b.rate = Number(row.bill_rate);
      }
      for (const row of a.data ?? []) {
        if (isDemob(row)) continue;
        const s = get(row.location_id);
        const pending = row.status === "pending";
        if (pending) s.pending += 1; else s.assigned += 1;
        if (row.role_label) {
          const b = (s.byRole[row.role_label] ??= { needed: 0, assigned: 0, pending: 0, rate: null });
          if (pending) b.pending += 1; else b.assigned += 1;
        }
      }
      return out;
    },
  });
}

export function useActivePersonnelLite(enabled: boolean) {
  return useQuery({
    queryKey: ["personnel-lite-active"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.from("personnel").select("id, first_name, last_name, phone, status, vendor_id, employer_customer_id, non_billable, on_bench, bench_rank")
        .eq("status", "active").order("first_name", { ascending: true }).limit(2000);
      if (error) throw error;
      return (data ?? []) as { id: string; first_name: string | null; last_name: string | null; phone: string | null; status: string; vendor_id: string | null; employer_customer_id: string | null; non_billable: boolean; on_bench: boolean; bench_rank: number | null }[];
    },
  });
}

/** One batched query: all active project assignments -> personnel_id mapped to project name. */
export function useActiveProjectAssignmentMap(enabled: boolean) {
  return useQuery({
    queryKey: ["active-project-assignments-map"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.from("personnel_project_assignments")
        .select("personnel_id, projects:project_id(name)")
        .eq("status", "active");
      if (error) throw error;
      const map: Record<string, string> = {};
      for (const row of data ?? []) {
        const name = (row as any).projects?.name;
        if (row.personnel_id && name && !map[row.personnel_id]) map[row.personnel_id] = name;
      }
      return map;
    },
  });
}

/** Diff-save a location's requirement rows (insert/update/delete). */
export async function saveLocationRequirements(
  locationId: string,
  rows: { id?: string; role_label: string; headcount_needed: number; bill_rate: number | null }[],
  existing: LocationRequirement[],
) {
  await saveManualRequirements(locationId, rows, existing);
}

/** All active assignments across many locations in one round-trip (+ one name lookup). */
export function useLocationsAssignments(locationIds: string[]) {
  const ids = [...new Set(locationIds)].sort();
  return useQuery({
    // Under the summary key so every staffing mutation invalidates it.
    queryKey: ["location-staffing-summary", "assignments", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await db.from("location_assignments")
        .select("id, location_id, personnel_id, role_label, status, assigned_at")
        .in("location_id", ids).eq("status", "active").order("assigned_at", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as Omit<LocationAssignment, "personnel">[];
      const pids = [...new Set(rows.map((r) => r.personnel_id))];
      const names: Record<string, { first_name: string | null; last_name: string | null }> = {};
      if (pids.length) {
        const { data: dir, error: dErr } = await db.from("personnel_directory").select("id, first_name, last_name").in("id", pids);
        if (dErr) throw dErr;
        for (const r of dir ?? []) names[r.id] = { first_name: r.first_name, last_name: r.last_name };
      }
      return rows.map((r) => ({ ...r, personnel: names[r.personnel_id] ?? null })) as LocationAssignment[];
    },
  });
}
