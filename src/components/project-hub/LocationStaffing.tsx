import { LocationRoster } from "./LocationRoster";
import { ShiftCrew } from "./ShiftCrew";
import { SizeSummary } from '@/components/personnel/SizeSummary';
import { LocationRosterBoard } from "./LocationRosterBoard";
import { LocationDayAttendance, type CrewGear } from "./LocationDayAttendance";
import { useLocationAuthorization } from '@/hooks/useLocationAuthorization';
import { toast } from 'sonner';
import { JoinRequests } from './JoinRequests';
import { QuickAddPerson } from './QuickAddPerson';
import { useLocationProjectId, useProjectVendors } from '@/integrations/supabase/hooks/useProjectVendors';
import { AddProjectVendor } from './ProjectVendorPicker';
import { AddToProject } from './ProjectPersonnelRoster';
import { useProjectPersonnelRoster } from '@/integrations/supabase/hooks/useProjectPersonnelRoster';
import { useProjectAgencies } from '@/hooks/useProjectAgencies';
import { useUserRole } from '@/hooks/useUserRole';
import { LogTimeDialog } from '@/components/personnel/lifecycle/LogTimeDialog';
import { AddExpenseDialog } from '@/components/personnel/lifecycle/AddExpenseDialog';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ListChecks, Loader2, MessageSquare, Plus, Trash2, UserPlus, X } from "lucide-react";
import { SendSiteTextDialog, TextedCaption, useLastSiteTexts } from "./SendSiteTextDialog";
import { autoMobilize, useInvalidateStatus } from "@/integrations/supabase/hooks/usePersonnelStatus";
import { ROLE_TAGS } from "@/lib/roleTags";
import { cn } from "@/lib/utils";
import { usePersonnelTags } from "@/hooks/usePersonnelTags";
import { BenchStar, TagChips, TagFilter } from "@/components/personnel/PersonnelTags";
import { NonBillableChip } from "@/components/personnel/NonBillableChip";
import { SEGMENT_LABEL, matchesAllTags, personnelSegment, pickerCompare } from "@/lib/personnelSegment";
import {
  LocationStaffingSummary, useActivePersonnelLite, useAddLocationRequirement, useAssignPersonnel,
  useDeleteLocationRequirement, useLocationAssignments, useLocationRequirements, useUnassignPersonnel,
  useUpdateLocationRequirement,
} from "@/integrations/supabase/hooks/useLocationStaffing";

const CUSTOM = "__custom__";
const NONE = "__none__";

export function RolePicker({ value, onChange, options, allowNone }: { value: string; onChange: (v: string) => void; options: string[]; allowNone?: boolean }) {
  const isCustom = value !== "" && !options.includes(value);
  const [custom, setCustom] = useState(isCustom);
  if (custom) {
    return (
      <div className="flex gap-1 flex-1 min-w-0">
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Custom role" className="h-9" autoFocus />
        <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={() => { setCustom(false); onChange(""); }} aria-label="Cancel custom"><X className="h-4 w-4" /></Button>
      </div>
    );
  }
  return (
    <Select value={value || (allowNone ? NONE : undefined)} onValueChange={(v) => {
      if (v === CUSTOM) { setCustom(true); onChange(""); } else onChange(v === NONE ? "" : v);
    }}>
      <SelectTrigger className="h-9 flex-1 min-w-0"><SelectValue placeholder="Select role" /></SelectTrigger>
      <SelectContent>
        {allowNone && <SelectItem value={NONE}>No role</SelectItem>}
        {options.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
        <SelectItem value={CUSTOM}>Custom…</SelectItem>
      </SelectContent>
    </Select>
  );
}

function RequirementsDialog({ locationId, open, onOpenChange }: { locationId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: reqs = [], isLoading } = useLocationRequirements(open ? locationId : undefined);
  const add = useAddLocationRequirement();
  const upd = useUpdateLocationRequirement();
  const del = useDeleteLocationRequirement();
  const saving = add.isPending || upd.isPending || del.isPending;
  const [role, setRole] = useState("");
  const [count, setCount] = useState(1);
  const [rate, setRate] = useState("");
  const options = [...ROLE_TAGS] as string[];

  return (
    <Dialog open={open} onOpenChange={v=>{if(!saving)onOpenChange(v);}}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Staffing requirements</DialogTitle></DialogHeader>
        <fieldset disabled={saving} className="space-y-2">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : reqs.length === 0 && <p className="text-sm text-muted-foreground">No requirements yet.</p>}
          {reqs.map((r) => (
            <div key={r.id} className="flex items-center gap-2">
              <span className="flex-1 text-sm truncate">{r.role_label}</span>
              <Input aria-label={`${r.role_label} headcount`} type="number" min={0} defaultValue={r.headcount_needed} className="h-9 w-20"
                onBlur={(e) => {
                  const n = Math.max(0, parseInt(e.target.value) || 0);
                  if (n !== r.headcount_needed) upd.mutate({ id: r.id, location_id: locationId, headcount_needed: n });
                }} />
              <Input type="number" min={0} step="0.01" placeholder="$/hr" defaultValue={r.bill_rate ?? ""} className="h-9 w-24"
                onBlur={(e) => {
                  const v = e.target.value.trim() ? Number(e.target.value) : null;
                  if (v !== (r.bill_rate ?? null)) upd.mutate({ id: r.id, location_id: locationId, bill_rate: v });
                }} />
              <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => del.mutate({ id: r.id, location_id: locationId })} aria-label="Delete requirement">
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-2 border-t">
            <RolePicker value={role} onChange={setRole} options={options} />
            <Input type="number" min={1} value={count} onChange={(e) => setCount(Math.max(1, parseInt(e.target.value) || 1))} className="h-9 w-20" />
            <Input type="number" min={0} step="0.01" placeholder="$/hr" value={rate} onChange={(e) => setRate(e.target.value)} className="h-9 w-24" />
            <Button size="sm" disabled={!role.trim() || add.isPending} onClick={() => {
              add.mutate({ location_id: locationId, role_label: role.trim(), headcount_needed: count, bill_rate: rate.trim() ? Number(rate) : null }, { onSuccess: () => { setRole(""); setCount(1); setRate(""); } });
            }}><Plus className="h-4 w-4 mr-1" />Add</Button>
          </div>
        </fieldset>
        <DialogFooter><Button disabled={saving} variant="outline" onClick={() => onOpenChange(false)}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AssignDialog({ locationId, open, onOpenChange, assignedIds, roleOptions, onAssigned, defaultRole }: {
  defaultRole?: string; locationId: string; open: boolean; onOpenChange: (o: boolean) => void; assignedIds: Set<string>; roleOptions: string[]; onAssigned?: (ids: string[]) => void;
}) {
  const { data: pickerProjectId } = useLocationProjectId(locationId);
  const { data: people = [], isLoading } = useProjectPersonnelRoster(pickerProjectId,open);
  const pickerVendors = useProjectVendors(pickerProjectId);
  const assign = useAssignPersonnel();
  const { isAdmin, isManager } = useUserRole();
  const [quick, setQuick] = useState(false);
  const [quickText, setQuickText] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const { data: tagData } = usePersonnelTags();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [role, setRole] = useState(defaultRole ?? "");
  const [seenDefault, setSeenDefault] = useState(defaultRole);
  if (defaultRole !== seenDefault) { setSeenDefault(defaultRole); setRole(defaultRole ?? ""); }

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const digits = s.replace(/\D/g, "");
    return people.filter((p) => {
      if (!matchesAllTags(tagData?.byPerson[p.id], tags)) return false;
      if (!s) return true;
      const name = `${p.first_name ?? ""} ${p.last_name ?? ""}`.toLowerCase();
      return name.includes(s);
    }).sort(pickerCompare).slice(0, 200);
  }, [people, q, tags, tagData, pickerVendors.data]);

  const toggle = (id: string) => setSel((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const opts = roleOptions.length ? roleOptions : ([...ROLE_TAGS] as string[]);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setSel(new Set()); setQ(""); setTags([]); setRole(defaultRole ?? ""); } onOpenChange(o); }}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Assign personnel</DialogTitle></DialogHeader>
        {(isAdmin || isManager) && <Button size="sm" variant="outline" onClick={() => setQuick(v => !v)}><Plus className="h-4 w-4 mr-1" />Quick add</Button>}
        {!quick && pickerProjectId && <AddToProject projectId={pickerProjectId}/>}
        {quick && <QuickAddPerson locationId={locationId} role={role} onDone={(id, hasPhone) => { setQuick(false); if (hasPhone) setQuickText(id); else { onOpenChange(false); } }} />}
        {!quick && <><Input placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <TagFilter value={tags} onChange={setTags} />
        <div className="max-h-[50vh] overflow-y-auto border rounded-md divide-y">
          {isLoading ? <div className="p-4"><Loader2 className="h-4 w-4 animate-spin" /></div> :
            filtered.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{people.length?'No matches.':'No personnel on this project yet'}</p> :
            filtered.map((p, i) => {
              const already = assignedIds.has(p.id);
              const segment = personnelSegment(p);
              const header = i === 0 || personnelSegment(filtered[i - 1]) !== segment;
              return (<div key={p.id}>
                {header && <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground bg-muted/50">{SEGMENT_LABEL[segment]}</div>}
                <label className={cn("flex items-center gap-3 px-3 py-2 min-h-11 cursor-pointer", already && "opacity-60 cursor-not-allowed")}>
                  <Checkbox checked={already || sel.has(p.id)} disabled={already} onCheckedChange={() => toggle(p.id)} />
                  <span className="flex-1 min-w-0 text-sm truncate"><BenchStar on={p.on_bench} /> {[p.first_name, p.last_name].filter(Boolean).join(" ")} <NonBillableChip value={p.non_billable} /> <TagChips tags={tagData?.byPerson[p.id]} max={3} /></span>
                  <span className="text-xs text-muted-foreground shrink-0">{already ? "Assigned" : ''}</span>
                </label></div>
              );
            })}
        </div>
        </>}
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground shrink-0">Role</span>
          <RolePicker value={role} onChange={setRole} options={opts} allowNone />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          {!quick && <Button disabled={sel.size === 0 || assign.isPending} onClick={() => {
            assign.mutate({ location_id: locationId, personnel_ids: [...sel], role_label: role.trim() || null }, {
              onSuccess: () => { const ids = [...sel]; setSel(new Set()); onOpenChange(false); onAssigned?.(ids); },
            });
          }}>
            {assign.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Assign {sel.size || ""}
          </Button>}
        </DialogFooter>
      </DialogContent>
      <SendSiteTextDialog open={!!quickText} onOpenChange={v => { if (!v) { setQuickText(null); onOpenChange(false); } }} personnelIds={quickText ? [quickText] : []} locationId={locationId} />
    </Dialog>
  );
}

export function LocationStaffing({ locationId, summary, canWrite, projectId, locationName, timezone, mobeDate, crewMode=false, board=false }: {
  /** Show the positions board (filled/needed, pending onboarding, recruiting) above the day list. */
  board?: boolean; crewMode?: boolean; locationId: string; summary?: LocationStaffingSummary; canWrite: boolean; projectId?: string; locationName?: string; timezone?: string | null;
  /** Site start date (YYYY-MM-DD): before it, people on the roster read "Assigned – before start". */
  mobeDate?: string | null;
}) {
  const authorization = useLocationAuthorization([{id:locationId,timezone}]);
  const [params, setParams] = useSearchParams();
  const [logFor,setLogFor] = useState<string>();
  const [expenseFor,setExpenseFor] = useState<string>();
  const [replacementRole,setReplacementRole]=useState<string|undefined>();
  const invStatus = useInvalidateStatus();
  const agencies = useProjectAgencies(projectId || '');
  const { data: assignments = [] } = useLocationAssignments(locationId);
  const unassign = useUnassignPersonnel();
  const reqRoles = Object.keys(summary?.byRole ?? {});
  const [reqOpen, setReqOpen] = useState(false);
  const [asgOpen, setAsgOpen] = useState(false);
  const [textIds, setTextIds] = useState<string[] | null>(null);
  const { data: texted = {} } = useLastSiteTexts([locationId]);
  const roles = Object.entries(summary?.byRole ?? {}).filter(([, v]) => v.needed > 0);
  const assignedIds = useMemo(() => new Set(assignments.map((a) => a.personnel_id)), [assignments]);
  const { data: phones = {} } = useQuery({ queryKey: ['staffing-phones', locationId, [...assignedIds]], enabled: canWrite && assignedIds.size > 0, queryFn: async () => { const { data, error } = await supabase.from('personnel').select('id,phone').in('id', [...assignedIds]); if (error) throw error; return Object.fromEntries(data.map(p => [p.id, p.phone])); } });
  // Sizes and own safety gear (filled by workers on the assignment confirmation page) for the roster export.
  const { data: gear = {} } = useQuery({ queryKey: ['staffing-gear', locationId, [...assignedIds]], enabled: crewMode && assignedIds.size > 0, queryFn: async () => { const { data, error } = await (supabase.from('personnel') as any).select('id,shirt_size,pants_waist,pants_length,boot_size,own_ppe').in('id', [...assignedIds]); if (error) throw error; return Object.fromEntries((data as CrewGear[]).map(p => [p.id, p])) as Record<string, CrewGear>; } });
  const needed = summary?.needed ?? 0;
  const assigned = summary?.assigned ?? assignments.filter(a=>!a.demobilized).length;

  useEffect(() => {
    const action = params.get('action');
    if (!canWrite || (action !== 'assign' && action !== 'text')) return;
    if (action === 'text' && !assignments.length) return;
    if (action === 'assign') setAsgOpen(true);
    else setTextIds(assignments.map(a => a.personnel_id));
    setParams(prev => { const next = new URLSearchParams(prev); next.delete('action'); return next; }, { replace: true });
  }, [params, canWrite, assignments, setParams]);
  const removePerson = (a: (typeof assignments)[number]) => unassign.mutate({ id:a.id,location_id:locationId }, {onSuccess:async()=>{const result=await authorization.refetch();if(result.data?.[locationId]?.under)toast.success('Under authorized staffing',{action:{label:'Find replacement',onClick:()=>{setReplacementRole(a.role_label||undefined);setAsgOpen(true);}}});}});
  const tools = <>{projectId && <JoinRequests projectId={projectId} locationId={locationId} />}</>;
  return (
    <div className={crewMode ? "space-y-2" : "pt-2 border-t space-y-2"}>
      {board && projectId && <LocationRosterBoard projectId={projectId} locationId={locationId} locationName={locationName ?? 'this site'} summary={summary} assignments={assignments} canWrite={canWrite} onAssign={(role) => { setReplacementRole(role); setAsgOpen(true); }} />}
      {crewMode && <ShiftCrew locationId={locationId} canWrite={canWrite} />}
      {board && <h2 className="font-semibold pt-2">Day list</h2>}
      {crewMode ? <><SizeSummary className="mb-2" people={[...assignedIds].map(id => gear[id])} /><LocationDayAttendance projectId={projectId || ''} locationId={locationId} timezone={timezone} canWrite={canWrite} crew={{ agencies, phones, gear, assignments, onText: setTextIds, header: tools, onAssign: () => setAsgOpen(true), onRequirements: () => setReqOpen(true) }} /></> : <><div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium whitespace-nowrap">Staffed {assigned}/{needed}{(summary?.pending ?? 0) > 0 && <span className="ml-1 text-xs font-normal text-warning">· {summary?.pending} pending onboarding</span>}{assignments.some(a=>a.demobilized)&&<span className="ml-1 text-xs font-normal text-muted-foreground">· {assignments.filter(a=>a.demobilized).length} unassigned from project, not counted</span>}</span>
        {projectId && <JoinRequests projectId={projectId} locationId={locationId} />}
        {canWrite && (
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setReqOpen(true)}><ListChecks className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Requirements</span></Button>
            <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setAsgOpen(true)}><UserPlus className="h-4 w-4 mr-1" />Assign</Button>
          </div>
        )}
      </div>
      <ShiftCrew locationId={locationId} canWrite={canWrite} />
      <LocationRoster locationId={locationId} projectId={projectId} timezone={timezone} mobeDate={mobeDate} canWrite={canWrite} assignments={assignments} reqRoles={reqRoles}
        byRole={summary?.byRole ?? {}} agencies={agencies} phones={phones} texted={texted} onText={setTextIds} onLog={setLogFor} onExpense={setExpenseFor} onUnassign={removePerson} /></>}
      {canWrite && <RequirementsDialog locationId={locationId} open={reqOpen} onOpenChange={setReqOpen} />}
      {canWrite && (
        <AssignDialog locationId={locationId} open={asgOpen} onOpenChange={v=>{setAsgOpen(v);if(!v)setReplacementRole(undefined);}} assignedIds={assignedIds} defaultRole={replacementRole}
          roleOptions={Object.keys(summary?.byRole ?? {})} onAssigned={(ids) => {
            if (!ids.length) return;
            setTextIds(ids);
            // Silent: mark newly assigned people as mobilizing for this project (skips those already mobilizing/activated here).
            if (projectId) autoMobilize(ids, projectId, `Assigned to ${locationName ?? "location"}`).then(invStatus).catch((e) => console.warn("auto-mobilize failed", e));
          }} />
      )}
      <LogTimeDialog open={!!logFor} onOpenChange={v=>{if(!v)setLogFor(undefined);}} projectId={projectId || ''} personnelId={logFor} locationId={locationId}/>
      <AddExpenseDialog open={!!expenseFor} onOpenChange={v=>{if(!v)setExpenseFor(undefined);}} projectId={projectId} personnelId={expenseFor} lockProject/>
      <SendSiteTextDialog open={!!textIds} onOpenChange={(o) => !o && setTextIds(null)} personnelIds={textIds ?? []} locationId={locationId} />
    </div>
  );
}
