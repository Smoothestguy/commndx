import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Switch } from '@/components/ui/switch';
import { useAgencyTaskOrder, useIssueAgencyTaskOrder, useSaveAgencyTaskOrder, useSetAgencyTaskOrderStatus, type TaskOrderDraft } from '@/hooks/useAgencyPortal';
import { OT_BASIS_LABEL, CADENCE_LABEL, COMPANY_REQUIREMENTS, LODGING_LABEL, WORKER_REQUIREMENTS, money, positionProblem, requirementKey, type AgencyPosition, type Requirement } from '@/lib/agencyTaskOrder';

const blank = (vendorId: string): TaskOrderDraft => ({
  vendor_id: vendorId, location_id: '', title: '', start_date: '', end_date: '', shifts: [{ name: 'Day', start: '07:00', end: '19:00' }],
  per_diem_rate: '', lodging: 'not_included', lodging_rate: '', lodging_note: '', mob_demob: 'not_paid', mob_demob_amount: '', mob_demob_note: '',
  payment_terms: '', net_days: '30', timesheet_cadence: 'weekly', terms_text: '', ot_basis: 'weekly', ot_after_hours: '40', frg_issues_gear: false,
  positions: [{ label: '', headcount: 1, agency_rate: 0, ot_multiplier: 1.5, rate_bracket_id: null }],
  company: COMPANY_REQUIREMENTS.map((r) => ({ ...r })), worker: WORKER_REQUIREMENTS.slice(0, 1).map((r) => ({ ...r })),
});
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

function RequirementList({ title, standard, value, onChange }: { title: string; standard: Requirement[]; value: Requirement[]; onChange: (v: Requirement[]) => void }) {
  const [extra, setExtra] = useState('');
  const has = (key: string) => value.some((r) => r.key === key);
  const custom = value.filter((r) => !standard.some((s) => s.key === r.key));
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{title}</legend>
      {standard.map((s) => {
        const row = value.find((r) => r.key === s.key);
        return (
          <div key={s.key} className="flex flex-wrap items-center gap-2">
            <Checkbox id={`req-${title}-${s.key}`} checked={!!row} onCheckedChange={(on) => onChange(on ? [...value, { ...s }] : value.filter((r) => r.key !== s.key))} />
            <Label htmlFor={`req-${title}-${s.key}`} className="min-w-0 font-normal">{s.label}</Label>
            {row && (s.key === 'certifications' || s.key === 'ppe') && (
              <Input aria-label={`${s.label} details`} className="h-9 min-w-0 flex-1 basis-48" value={row.label} maxLength={160}
                onChange={(e) => onChange(value.map((r) => (r.key === s.key ? { ...r, label: e.target.value } : r)))} />
            )}
          </div>
        );
      })}
      {custom.map((r) => (
        <div key={r.key} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 break-words">{r.label}</span>
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${r.label}`} onClick={() => onChange(value.filter((x) => x.key !== r.key))}><Trash2 className="h-4 w-4" /></Button></div>
      ))}
      <div className="flex gap-2">
        <Input aria-label={`Other ${title.toLowerCase()}`} placeholder="Other requirement" value={extra} maxLength={160} onChange={(e) => setExtra(e.target.value)} />
        <Button type="button" variant="outline" className="min-h-10 shrink-0" disabled={extra.trim().length < 2 || has(requirementKey(extra))}
          onClick={() => { onChange([...value, { key: requirementKey(extra), label: extra.trim() }]); setExtra(''); }}>Add</Button>
      </div>
    </fieldset>
  );
}

/** Create or edit one agency task order, issue it to the agency, and see each version and its acceptance. */
export function AgencyTaskOrderEditor({ vendorId, vendorName, orderId, onClose }: { vendorId: string; vendorName: string; orderId?: string; onClose: () => void }) {
  const [id, setId] = useState(orderId);
  const loaded = useAgencyTaskOrder(id);
  const [d, setD] = useState<TaskOrderDraft>(() => blank(vendorId));
  const [dirty, setDirty] = useState(!orderId);
  const [confirmIssue, setConfirmIssue] = useState(false);
  const save = useSaveAgencyTaskOrder(), issue = useIssueAgencyTaskOrder(), setStatus = useSetAgencyTaskOrderStatus();
  const set = (patch: Partial<TaskOrderDraft>) => { setD((prev) => ({ ...prev, ...patch })); setDirty(true); };

  useEffect(() => {
    if (!loaded.data || dirty) return;
    const o = loaded.data.order;
    setD({ id: o.id, vendor_id: o.vendor_id, location_id: o.location_id, title: o.title, start_date: str(o.start_date), end_date: str(o.end_date),
      shifts: Array.isArray(o.shifts) ? (o.shifts as never) : [], per_diem_rate: str(o.per_diem_rate), lodging: o.lodging, lodging_rate: str(o.lodging_rate), lodging_note: str(o.lodging_note),
      mob_demob: o.mob_demob, mob_demob_amount: str(o.mob_demob_amount), mob_demob_note: str(o.mob_demob_note), payment_terms: str(o.payment_terms), net_days: String((o as { net_days?: number | null }).net_days ?? 30), timesheet_cadence: o.timesheet_cadence, terms_text: str(o.terms_text), ot_basis: o.ot_basis, ot_after_hours: str(o.ot_after_hours), frg_issues_gear: !!o.frg_issues_gear,
      positions: loaded.data.positions, company: loaded.data.company, worker: loaded.data.worker });
  }, [loaded.data, dirty]);

  const sites = useQuery({ queryKey: ['agency-to-sites'], queryFn: async () => {
    const { data, error } = await supabase.from('project_locations').select('id, name, project_number, status, project_id, projects(name)').neq('status', 'closed').order('name').limit(1000);
    if (error) throw error; return data ?? [];
  } });
  const site = sites.data?.find((s) => s.id === d.location_id);
  const brackets = useQuery({ queryKey: ['agency-to-brackets', site?.project_id], enabled: !!site?.project_id, queryFn: async () => {
    const { data, error } = await supabase.from('project_rate_brackets').select('id, name, bill_rate').eq('project_id', site!.project_id).eq('is_active', true).order('name');
    if (error) throw error; return data ?? [];
  } });

  const order = loaded.data?.order;
  const closed = order?.status === 'closed' || order?.status === 'cancelled';
  const latest = loaded.data?.versions[0];
  const busy = save.isPending || issue.isPending;
  const problem = useMemo(() => (!d.location_id ? 'Choose the site.' : d.title.trim().length < 2 ? 'Add a title.' : positionProblem(d.positions)), [d]);
  const setPos = (i: number, patch: Partial<AgencyPosition>) => set({ positions: d.positions.map((p, n) => (n === i ? { ...p, ...patch } : p)) });

  const doSave = async (): Promise<string | null> => {
    if (problem) { toast.error(problem); return null; }
    try { const saved = await save.mutateAsync({ ...d, id }); setId(saved); setDirty(false); return saved; }
    catch (e) { toast.error((e as Error).message); return null; }
  };
  const doIssue = async () => {
    const saved = dirty ? await doSave() : id ?? null;
    if (!saved) return;
    issue.mutate(saved, { onSuccess: (r) => toast.success(`Version ${r.version} issued to ${vendorName}`), onError: (e) => toast.error((e as Error).message) });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{order ? `${order.number} · ${vendorName}` : `New agency task order · ${vendorName}`}</DialogTitle>
          <DialogDescription>The task order is the agreement: what FF pays this agency at one site. The agency sees only this task order, never customer rates.</DialogDescription>
        </DialogHeader>
        {id && loaded.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : id && loaded.isError ? <p role="alert" className="text-sm text-destructive">Could not load this task order.</p> : (
          <div className="space-y-6">
            {order && <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline">{closed ? 'Closed' : order.current_version === 0 ? 'Draft, not sent' : `Version ${order.current_version} issued`}</Badge>
              {order.accepted_version === order.current_version && order.current_version > 0 && <Badge>Signed by the agency</Badge>}
              {order.current_version > 0 && order.accepted_version !== order.current_version && !closed && <Badge variant="secondary">Unsigned</Badge>}
              {dirty && order.current_version > 0 && <span className="text-muted-foreground">Unsaved changes. The agency keeps seeing version {order.current_version} until you issue a new one.</span>}
            </div>}

            <section className="grid gap-3 sm:grid-cols-2" aria-label="Site and dates">
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="ato-site">Site</Label>
                <Select value={d.location_id} onValueChange={(location_id) => set({ location_id, positions: d.positions.map((p) => ({ ...p, rate_bracket_id: null })) })} disabled={!!id}>
                  <SelectTrigger id="ato-site"><SelectValue placeholder={sites.isLoading ? 'Loading sites…' : 'Choose a site'} /></SelectTrigger>
                  <SelectContent>{(sites.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{[(s.projects as { name?: string } | null)?.name, s.name, s.project_number ? `#${s.project_number}` : null].filter(Boolean).join(' · ')}</SelectItem>)}</SelectContent>
                </Select>{id && <p className="text-xs text-muted-foreground">The site cannot change after the task order is created.</p>}</div>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="ato-title">Title</Label><Input id="ato-title" value={d.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="ato-start">Start date</Label><Input id="ato-start" type="date" value={d.start_date} onChange={(e) => set({ start_date: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="ato-end">End date (optional)</Label><Input id="ato-end" type="date" value={d.end_date} onChange={(e) => set({ end_date: e.target.value })} /></div>
            </section>

            <section className="space-y-2" aria-label="Shifts">
              <h3 className="text-sm font-medium">Shifts</h3>
              {d.shifts.map((s, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_9rem_9rem_auto] sm:items-end">
                  <div className="space-y-1"><Label htmlFor={`ato-shift-${i}`}>Name</Label><Input id={`ato-shift-${i}`} value={s.name} maxLength={40} onChange={(e) => set({ shifts: d.shifts.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })} /></div>
                  <Button type="button" variant="ghost" size="icon" className="self-end sm:order-last" aria-label={`Remove shift ${s.name}`} onClick={() => set({ shifts: d.shifts.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" /></Button>
                  <div className="space-y-1"><Label htmlFor={`ato-shift-s-${i}`}>Starts</Label><Input id={`ato-shift-s-${i}`} type="time" value={s.start} onChange={(e) => set({ shifts: d.shifts.map((x, n) => (n === i ? { ...x, start: e.target.value } : x)) })} /></div>
                  <div className="space-y-1"><Label htmlFor={`ato-shift-e-${i}`}>Ends</Label><Input id={`ato-shift-e-${i}`} type="time" value={s.end} onChange={(e) => set({ shifts: d.shifts.map((x, n) => (n === i ? { ...x, end: e.target.value } : x)) })} /></div>
                </div>
              ))}
              {d.shifts.length < 4 && <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => set({ shifts: [...d.shifts, { name: d.shifts.length ? 'Night' : 'Day', start: d.shifts.length ? '19:00' : '07:00', end: d.shifts.length ? '07:00' : '19:00' }] })}><Plus className="mr-1 h-4 w-4" />Add shift</Button>}
            </section>

            <section className="space-y-2" aria-label="Positions">
              <h3 className="text-sm font-medium">Positions and the rate paid to the agency</h3>
              {d.positions.map((p, i) => {
                const bracket = brackets.data?.find((b) => b.id === p.rate_bracket_id);
                return (
                  <div key={i} className="space-y-2 rounded-md border p-3" data-testid="ato-position">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_6rem_8rem_6rem_auto] sm:items-end">
                      <div className="col-span-2 space-y-1 sm:col-span-1"><Label htmlFor={`ato-pos-${i}`}>Position</Label><Input id={`ato-pos-${i}`} value={p.label} maxLength={120} onChange={(e) => setPos(i, { label: e.target.value })} /></div>
                      <div className="space-y-1"><Label htmlFor={`ato-hc-${i}`}>Headcount</Label><Input id={`ato-hc-${i}`} type="number" inputMode="numeric" min={1} step={1} value={p.headcount} onChange={(e) => setPos(i, { headcount: Math.trunc(Number(e.target.value)) })} /></div>
                      <div className="space-y-1"><Label htmlFor={`ato-rate-${i}`}>Agency rate $/hr</Label><Input id={`ato-rate-${i}`} type="number" inputMode="decimal" min={0} step="0.01" value={p.agency_rate} onChange={(e) => setPos(i, { agency_rate: Number(e.target.value) })} /></div>
                      <div className="space-y-1"><Label htmlFor={`ato-ot-${i}`}>OT x</Label><Input id={`ato-ot-${i}`} type="number" inputMode="decimal" min={1} max={3} step="0.05" value={p.ot_multiplier} onChange={(e) => setPos(i, { ot_multiplier: Number(e.target.value) })} /></div>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove position ${p.label || i + 1}`} disabled={d.positions.length === 1} onClick={() => set({ positions: d.positions.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                    {!!brackets.data?.length && (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Label htmlFor={`ato-br-${i}`} className="font-normal text-muted-foreground">Customer rate bracket (FF only, never shown to the agency)</Label>
                        <Select value={p.rate_bracket_id ?? 'none'} onValueChange={(v) => setPos(i, { rate_bracket_id: v === 'none' ? null : v })}>
                          <SelectTrigger id={`ato-br-${i}`} className="h-9 w-56 max-w-full"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="none">Not linked</SelectItem>{brackets.data.map((b) => <SelectItem key={b.id} value={b.id}>{b.name} ({money(Number(b.bill_rate))}/hr)</SelectItem>)}</SelectContent>
                        </Select>
                        {bracket && <span className="text-muted-foreground">Margin {money(Number(bracket.bill_rate) - p.agency_rate)}/hr</span>}
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="ato-otb">Overtime is counted</Label>
                  <Select value={d.ot_basis} onValueChange={(ot_basis) => set({ ot_basis, ot_after_hours: ot_basis === 'daily' ? '8' : '40' })}><SelectTrigger id="ato-otb"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(OT_BASIS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
                {d.ot_basis !== 'none' && <div className="space-y-1"><Label htmlFor="ato-ota">Overtime starts after (hours per {d.ot_basis === 'daily' ? 'day' : 'week'})</Label>
                  <Input id="ato-ota" type="number" inputMode="decimal" min={1} step="0.5" value={d.ot_after_hours} onChange={(e) => set({ ot_after_hours: e.target.value })} /></div>}
              </div>
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => set({ positions: [...d.positions, { label: '', headcount: 1, agency_rate: 0, ot_multiplier: 1.5, rate_bracket_id: null }] })}><Plus className="mr-1 h-4 w-4" />Add position</Button>
            </section>

            <section className="grid gap-3 sm:grid-cols-2" aria-label="Allowances">
              <div className="space-y-1"><Label htmlFor="ato-pd">Per diem, per person per day worked ($)</Label><Input id="ato-pd" type="number" inputMode="decimal" min={0} step="0.01" value={d.per_diem_rate} placeholder="None" onChange={(e) => set({ per_diem_rate: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="ato-lodging">Lodging</Label>
                <Select value={d.lodging} onValueChange={(lodging) => set({ lodging })}><SelectTrigger id="ato-lodging"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(LODGING_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
              {d.lodging === 'allowance' && <div className="space-y-1"><Label htmlFor="ato-lr">Lodging allowance ($ per night)</Label><Input id="ato-lr" type="number" inputMode="decimal" min={0} step="0.01" value={d.lodging_rate} onChange={(e) => set({ lodging_rate: e.target.value })} /></div>}
              <div className="space-y-1"><Label htmlFor="ato-ln">Lodging notes</Label><Input id="ato-ln" value={d.lodging_note} maxLength={300} onChange={(e) => set({ lodging_note: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="ato-mob">Mobilization / demobilization</Label>
                <Select value={d.mob_demob} onValueChange={(mob_demob) => set({ mob_demob })}><SelectTrigger id="ato-mob"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="not_paid">Not paid</SelectItem><SelectItem value="paid">Paid</SelectItem></SelectContent></Select></div>
              {d.mob_demob === 'paid' && <div className="space-y-1"><Label htmlFor="ato-ma">Mob/demob amount per person ($)</Label><Input id="ato-ma" type="number" inputMode="decimal" min={0} step="0.01" value={d.mob_demob_amount} onChange={(e) => set({ mob_demob_amount: e.target.value })} /></div>}
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="ato-mn">Mob/demob notes</Label><Input id="ato-mn" value={d.mob_demob_note} maxLength={300} onChange={(e) => set({ mob_demob_note: e.target.value })} /></div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2" aria-label="Terms">
              <div className="space-y-1"><Label htmlFor="ato-pay">Payment terms: net days from the invoice date</Label>
                <Input id="ato-pay" type="number" inputMode="numeric" min={0} max={180} step={1} value={d.net_days} onChange={(e) => set({ net_days: e.target.value })} />
                <p className="text-xs text-muted-foreground">Net {d.net_days || 30}: each invoice is due {d.net_days || 30} days after its invoice date.</p></div>
              <div className="space-y-1"><Label htmlFor="ato-cad">Timesheet approval</Label>
                <Select value={d.timesheet_cadence} onValueChange={(timesheet_cadence) => set({ timesheet_cadence })}><SelectTrigger id="ato-cad"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(CADENCE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="ato-terms">Additional terms (optional)</Label>
                <Textarea id="ato-terms" rows={6} value={d.terms_text} maxLength={20000} placeholder="Leave empty unless this task order needs extra wording. Nothing is shown to the agency when it is empty." onChange={(e) => set({ terms_text: e.target.value })} /></div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2" aria-label="Requirements">
              <RequirementList title="Company documents" standard={COMPANY_REQUIREMENTS} value={d.company} onChange={(company) => set({ company })} />
              <RequirementList title="Per-worker requirements" standard={WORKER_REQUIREMENTS} value={d.worker} onChange={(worker) => set({ worker })} />
              <div className="flex items-start gap-3 sm:col-span-2">
                <Switch id="ato-gear" checked={d.frg_issues_gear} onCheckedChange={(frg_issues_gear) => set({ frg_issues_gear })} />
                <Label htmlFor="ato-gear" className="leading-snug">Fairfield issues gear on this task order
                  <span className="block text-xs font-normal text-muted-foreground">On: the agency's workers are asked for shirt and boot size on their profile form. Off: they are not asked. Certifications are asked only when ticked above.</span></Label>
              </div>
            </section>

            {!!loaded.data?.versions.length && (
              <section className="space-y-2" aria-label="Versions">
                <h3 className="text-sm font-medium">Issued versions</h3>
                <ul className="divide-y rounded-md border" data-testid="ato-versions">
                  {loaded.data.versions.map((v) => (
                    <li key={v.id} className="space-y-1 p-3 text-sm">
                      <p className="font-medium">Version {v.version} · issued {new Date(v.issued_at).toLocaleString()}</p>
                      <p className="break-all text-xs text-muted-foreground">Fingerprint {v.sha256}</p>
                      {v.acceptance ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <span>Signed by {v.acceptance.signer_name}, {v.acceptance.signer_title}, {new Date(v.acceptance.accepted_at).toLocaleString()}</span>
                          <img src={v.acceptance.signature_png} alt={`Signature of ${v.acceptance.signer_name}`} className="h-12 max-w-[12rem] rounded border bg-white object-contain" />
                        </div>
                      ) : <p className="text-muted-foreground">{v.version === latest?.version ? 'Unsigned' : 'Replaced before it was signed'}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          <div className="flex gap-2">
            {order && !closed && <Button type="button" variant="ghost" className="min-h-10" disabled={busy || setStatus.isPending}
              onClick={() => setStatus.mutate({ id: order.id, status: order.current_version === 0 ? 'cancelled' : 'closed' }, { onSuccess: () => { toast.success(order.current_version === 0 ? 'Draft removed' : 'Task order closed'); onClose(); }, onError: (e) => toast.error((e as Error).message) })}>
              {order.current_version === 0 ? 'Remove draft' : 'Close task order'}</Button>}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="min-h-10" disabled={busy} onClick={onClose}>Close window</Button>
            {!closed && <Button type="button" variant="outline" className="min-h-10" disabled={busy || !dirty} onClick={() => void doSave().then((ok) => ok && toast.success('Saved'))}>Save</Button>}
            {!closed && <Button type="button" className="min-h-10" disabled={busy} onClick={() => (problem ? toast.error(problem) : !d.start_date ? toast.error('Add a start date before issuing.') : setConfirmIssue(true))}>
              {order && order.current_version > 0 ? 'Issue new version' : 'Issue to agency'}</Button>}
          </div>
        </DialogFooter>
        <AlertDialog open={confirmIssue} onOpenChange={setConfirmIssue}>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>Issue to {vendorName}?</AlertDialogTitle>
              <AlertDialogDescription>The agency's portal will show this version with its rates and terms, and the agency admin can sign it. Signing is optional for now: an unsigned task order blocks nothing. {order && order.accepted_version ? 'The earlier signature stays on record for its own version.' : ''} No email or text is sent.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void doIssue()}>Issue</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
