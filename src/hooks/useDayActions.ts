import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useLogManualTime } from '@/integrations/supabase/hooks/useFieldMode';
import { useEditStayTimes } from '@/hooks/useEditStayTimes';
import { useProject } from '@/integrations/supabase/hooks/useProjects';
import { useProjectLocations } from '@/integrations/supabase/hooks/useProjectLocations';
import { locationTimeIso, manualTimeRange, scheduledShift } from '@/lib/manualTime';
import { nextDay } from '@/lib/signinSheets';
import type { Resolution } from '@/lib/dayStatus';

export type DayPerson = { id: string; name: string };
export type DayStay = { id: string; in_at: string; out_at: string | null };

/**
 * The day actions for one site and one day, shared by the day list below the roster and the roster table itself
 * (row menu, bulk bar, side panel), so both write exactly the same records:
 * "Mark on site" = the manual-visit saver with the person's shift times (10-second Undo), day marks =
 * `location_day_resolutions`, signature links = the `timesheet-signature` function, times = the stay editors.
 * Nothing here sends a text except `sendSignatureLinks`, and `markOnSite` only when `autoSignature` is passed.
 */
export function useDayActions({ projectId, locationId, tz, day, active = true, onChanged }: { projectId?: string; locationId: string; tz: string; day: string; active?: boolean; onChanged?: () => unknown }) {
  const qc = useQueryClient();
  const pid = projectId || '';
  const editTimes = useEditStayTimes(pid);
  const logTime = useLogManualTime(projectId);
  const { data: projectRow } = useProject(active ? pid : '');
  const { data: projLocations } = useProjectLocations(active ? pid : '');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const changed = async () => { void qc.invalidateQueries({ queryKey: ['visits-window'] }); void qc.invalidateQueries({ queryKey: ['site-roster-days', locationId] }); await onChanged?.(); };

  /** Reuse the existing signature-request sender (same as Missing signatures). This is the only action here that texts anyone. */
  const sendSignatureLinks = async (people: DayPerson[]) => {
    const failed: string[] = [];
    try {
      const { data, error } = await supabase.functions.invoke('timesheet-signature', { body: { action: 'request', location_id: locationId, sheet_date: day, personnel_ids: people.map(a => a.id) } });
      if (error) throw error;
      const res: { personnel_id: string; status: string }[] = data?.results ?? [];
      for (const a of people) {
        let st = res.find(x => x.personnel_id === a.id)?.status;
        if (st === 'already_requested') {
          const rs = await supabase.functions.invoke('timesheet-signature', { body: { action: 'resend', location_id: locationId, personnel_id: a.id } });
          st = rs.error ? 'failed' : rs.data?.results?.[0]?.status;
        }
        if (st !== 'requested' && st !== 'resent') failed.push(a.name);
      }
    } catch { failed.push(...people.map(a => a.name).filter(n => !failed.includes(n))); }
    if (failed.length < people.length) toast.success(`Signature link sent${people.length > 1 ? ` to ${people.length - failed.length}` : ''}.`);
    if (failed.length) toast.warning(`No signature text sent to: ${failed.join(', ')} (no phone, consent, or send failed).`);
  };

  /** Gets the person's signing link for staff to pass on themselves. Nothing is texted. */
  const copySignatureLink = async (p: DayPerson) => {
    try {
      const { data, error } = await supabase.functions.invoke('timesheet-signature', { body: { action: 'request', location_id: locationId, sheet_date: day, personnel_ids: [p.id], copy_only: true } });
      if (error) throw error;
      const r = data?.results?.[0];
      if (r?.status !== 'link' || !r.url) { toast.error(r?.reason === 'Nothing to sign' ? `${p.name} has nothing left to sign.` : r?.reason || 'Could not get the signature link.'); return; }
      try { await navigator.clipboard.writeText(r.url); toast.success(`Signature link for ${p.name} copied. Nothing was sent.`); }
      catch { window.prompt(`Copy the signature link for ${p.name}. Nothing was sent.`, r.url); }
    } catch { toast.error('Could not get the signature link.'); }
  };

  /**
   * "Mark on site": the existing manual-visit saver with the site's shift times for each person's shift (same record a
   * clock-in creates, flagged as staff-entered). Undo for 10 seconds removes exactly the stays just added; the
   * signature text, only when `autoSignature` is on, goes out after that window.
   */
  const markOnSite = async (people: (DayPerson & { shift: 'day' | 'night' })[], o: { autoSignature?: boolean } = {}) => {
    const loc = projLocations?.find(l => l.id === locationId) as any;
    const planFor = (kind: 'day' | 'night') => { const plan = scheduledShift(day, kind, loc, projectRow as any); return { plan, range: manualTimeRange(day, plan.timeIn, plan.timeOut, tz, plan.outDay) }; };
    const plans = { day: planFor('day'), night: planFor('night') };
    if (!projectId || people.some(p => !plans[p.shift].range)) { toast.error('Set this location\'s shift times first'); return false; }
    setBusy(true);
    const added: (DayPerson & { shift: 'day' | 'night'; inAt: string })[] = [];
    try {
      for (const p of people) {
        const range = plans[p.shift].range!;
        await logTime.mutateAsync({ personnel_id: p.id, location_id: locationId, day, in_at: range.inAt, out_at: range.outAt, note: 'Marked on site (shift default)' });
        added.push({ ...p, name: p.name || 'person', inAt: range.inAt });
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not mark on site'); }
    finally { setBusy(false); }
    if (!added.length) return false;
    await changed();
    const kinds = [...new Set(added.map(a => a.shift))];
    const span = kinds.map(k => `${plans[k].plan.timeIn.replace(':', '')}–${plans[k].plan.timeOut.replace(':', '')}`).join(' / ');
    const who = added.length === 1 ? added[0].name : `${added.length} people`;
    let undone = false;
    const settle = () => { if (!undone && o.autoSignature) void sendSignatureLinks(added); };
    toast.success(`${who} marked on site ${span}`, {
      duration: 10000, onAutoClose: settle, onDismiss: settle,
      action: { label: 'Undo', onClick: async () => {
        undone = true;
        try {
          // Only the staff-entered stays that start exactly where this action put them.
          const times = added.map(a => Date.parse(a.inAt));
          const found = await supabase.from('personnel_location_trail').select('visit_personnel_id,personnel_id,in_at,out_at').eq('location_id', locationId).in('personnel_id', added.map(a => a.id))
            .gte('in_at', new Date(Math.min(...times) - 60_000).toISOString()).lte('in_at', new Date(Math.max(...times) + 60_000).toISOString());
          if (found.error) throw found.error;
          const mine = (found.data ?? []).filter(s => s.visit_personnel_id && s.in_at && added.some(a => a.id === s.personnel_id && Date.parse(s.in_at!) === Date.parse(a.inAt)));
          const meta = mine.length ? await supabase.from('visit_personnel').select('id,manual_time_override,checked_in_by').in('id', mine.map(s => s.visit_personnel_id!)) : { data: [], error: null };
          if (meta.error) throw meta.error;
          const manual = new Set((meta.data ?? []).filter(m => m.manual_time_override || m.checked_in_by).map(m => m.id));
          const stays = mine.filter(s => manual.has(s.visit_personnel_id!));
          if (!stays.length) throw new Error('Could not find the entry to undo — remove it with Edit times');
          await editTimes.mutateAsync(stays.map(st => ({ id: st.visit_personnel_id!, inAt: st.in_at!, outAt: st.out_at, remove: true, note: 'Undo mark on site' })));
          toast.success('Undone');
        } catch (e) { toast.error(e instanceof Error ? e.message : 'Undo failed — remove the stay with Edit times'); }
        await changed();
      } },
    });
    return true;
  };

  /** Day off / Other site / No-show: a note for the day, never worked time, hours, headcount or billing. */
  const setMark = async (ids: string[], reason: Resolution) => {
    if (!ids.length) return false;
    const r = await supabase.from('location_day_resolutions').upsert(ids.map(personnel_id => ({ location_id: locationId, personnel_id, day, reason })), { onConflict: 'location_id,personnel_id,day' });
    if (r.error) { toast.error(r.error.message); return false; }
    await qc.invalidateQueries({ queryKey: ['location-day-resolutions', locationId, day] });
    return true;
  };
  const clearMark = async (resolutionId: string) => {
    const r = await supabase.from('location_day_resolutions').delete().eq('id', resolutionId);
    if (r.error) { toast.error(r.error.message); return false; }
    await qc.invalidateQueries({ queryKey: ['location-day-resolutions', locationId, day] });
    return true;
  };

  /** Times grid, time in: edits the first stay of the day; with no stay yet it waits for the time out. Throws with the reason. */
  const saveIn = async (p: DayPerson, stays: DayStay[], v: string) => {
    const st = stays[0];
    const inAt = locationTimeIso(day, v, tz);
    if (!inAt) throw new Error('Enter a valid time');
    if (st) { if (st.out_at && Date.parse(st.out_at) <= Date.parse(inAt)) throw new Error('Time in must be before time out'); await editTimes.mutateAsync([{ id: st.id, inAt, outAt: st.out_at, remove: false, note: 'Crew grid inline edit' }]); }
    else { setDrafts(d => ({ ...d, [p.id]: v })); toast.info(`Now enter ${p.name}'s time out to add them to this day`); return; }
    await changed();
  };
  /** Times grid, time out: edits the last stay of the day, or creates the stay from the pending time in. */
  const saveOut = async (p: DayPerson, stays: DayStay[], v: string) => {
    const st = stays.at(-1);
    const baseIn = st?.in_at ?? (drafts[p.id] ? locationTimeIso(day, drafts[p.id], tz) : null);
    if (!baseIn) throw new Error('Enter time in first');
    let outAt = locationTimeIso(day, v, tz);
    if (outAt && Date.parse(outAt) <= Date.parse(baseIn)) outAt = locationTimeIso(nextDay(day), v, tz);
    if (!outAt) throw new Error('Enter a valid time');
    if (st) await editTimes.mutateAsync([{ id: st.id, inAt: st.in_at, outAt, remove: false, note: 'Crew grid inline edit' }]);
    else { await logTime.mutateAsync({ personnel_id: p.id, location_id: locationId, day, in_at: baseIn, out_at: outAt, note: 'Crew grid inline entry' }); setDrafts(d => { const n = { ...d }; delete n[p.id]; return n; }); }
    toast.success('Saved'); await changed();
  };

  return { busy, drafts, markOnSite, setMark, clearMark, sendSignatureLinks, copySignatureLink, saveIn, saveOut };
}
