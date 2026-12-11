import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { defaultMoves, jobLabel, movesFor, onSiteAt, sinceLabel, subscribeMoveOnApprove, type MoveDecisions, type MoveOnApproveRequest, type PersonOtherJobs } from "@/lib/moveOnApprove";

const since = (iso: string | null) => (iso ? ` (since ${sinceLabel(iso)})` : "");
const OnSite = ({ site }: { site: string }) => (
  <p className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-sm">
    <span className="font-medium">On site now at {site}.</span> They can't be moved while clocked in — unassign them from {site} after they clock out.
  </p>
);

/** App-wide prompt shown before an approval finishes when the person is active on a different job. Nothing is written here. */
export function MoveOnApprovePrompt() {
  const [req, setReq] = useState<MoveOnApproveRequest | null>(null);
  const [ticked, setTicked] = useState<Record<string, string[]>>({});

  useEffect(() => subscribeMoveOnApprove((r) => {
    setReq(r);
    setTicked(Object.fromEntries((r?.people ?? []).map((p) => [p.application_id, defaultMoves(p).map((m) => m.project_id)])));
  }), []);

  if (!req) return null;
  const finish = (keepAll: boolean) => {
    const out: MoveDecisions = {};
    for (const p of req.people) out[p.application_id] = keepAll ? [] : movesFor(p, ticked[p.application_id] ?? []);
    req.resolve(out);
  };
  const toggle = (p: PersonOtherJobs, projectId: string, on: boolean) =>
    setTicked((t) => ({ ...t, [p.application_id]: on ? [...(t[p.application_id] ?? []), projectId] : (t[p.application_id] ?? []).filter((x) => x !== projectId) }));
  const cancel = <Button variant="ghost" onClick={() => req.resolve(null)}>Cancel</Button>;

  if (req.bulk) {
    const moving = req.people.filter((p) => (ticked[p.application_id] ?? []).length > 0 && !onSiteAt(p)).length;
    return (
      <Dialog open onOpenChange={(o) => { if (!o) req.resolve(null); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{req.people.length} {req.people.length === 1 ? "person is" : "people are"} already on another job</DialogTitle>
            <DialogDescription>Choose who moves to {req.people[0].this_job}. Moving unassigns them from the other job; their hours and history stay. Nobody is texted.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {req.people.map((p) => {
              const site = onSiteAt(p);
              const move = (ticked[p.application_id] ?? []).length > 0 && !site;
              const set = (on: boolean) => setTicked((t) => ({ ...t, [p.application_id]: on ? defaultMoves(p).map((m) => m.project_id) : [] }));
              return (
                <li key={p.application_id} className="rounded-md border p-2 space-y-2" data-testid="move-person">
                  <div className="text-sm">
                    <span className="font-medium">{p.name}</span>
                    {p.jobs.map((j) => <span key={j.project_id} className="block text-muted-foreground">{jobLabel(j)}{since(j.since)}</span>)}
                    {p.also_approved.length > 0 && <span className="block text-muted-foreground">Also approved for {p.also_approved.join(", ")}</span>}
                  </div>
                  {site ? <OnSite site={site} /> : p.jobs.length > 0 && (
                    <div className="flex gap-2">
                      <Button size="sm" className="min-h-[40px] flex-1" variant={move ? "default" : "outline"} onClick={() => set(true)}>Move here</Button>
                      <Button size="sm" className="min-h-[40px] flex-1" variant={move ? "outline" : "default"} onClick={() => set(false)}>Keep both</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <DialogFooter className="gap-2 sm:gap-2">
            {cancel}
            <Button onClick={() => finish(false)}>{moving ? `Approve all · move ${moving}` : "Approve all · keep both"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const p = req.people[0];
  const site = onSiteAt(p);
  const picked = ticked[p.application_id] ?? [];
  const one = p.jobs.length === 1 ? p.jobs[0] : null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) req.resolve(null); }}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{p.jobs.length ? `${p.name} is on another job` : `${p.name} is approved for another posting`}</DialogTitle>
          <DialogDescription>
            {one && `${p.name} is currently assigned to ${jobLabel(one)}${since(one.since)}. ${site ? `You can still approve them for ${p.this_job} and keep both.` : `Move them to ${p.this_job}?`}`}
            {p.jobs.length > 1 && `${p.name} is currently assigned to ${p.jobs.length} jobs. ${site ? `You can still approve them for ${p.this_job} and keep them all.` : `Move them to ${p.this_job}?`}`}
            {p.jobs.length === 0 && `${p.name} is already approved for ${p.also_approved.join(", ")}, with no crew assignment there yet. Approve them for ${p.this_job} too?`}
          </DialogDescription>
        </DialogHeader>
        {p.jobs.length > 1 && !site && (
          <div className="space-y-2">
            {p.jobs.map((j) => (
              <div key={j.project_id} className="flex items-start gap-2 rounded-md border p-2">
                <Checkbox id={`mv-${j.project_id}`} className="mt-0.5" checked={picked.includes(j.project_id)} onCheckedChange={(v) => toggle(p, j.project_id, v === true)} />
                <Label htmlFor={`mv-${j.project_id}`} className="font-normal leading-snug">{jobLabel(j)}<span className="block text-xs text-muted-foreground">{j.since ? `since ${sinceLabel(j.since)}` : ""}</span></Label>
              </div>
            ))}
          </div>
        )}
        {p.jobs.length > 1 && site && <ul className="text-sm text-muted-foreground list-disc pl-5">{p.jobs.map((j) => <li key={j.project_id}>{jobLabel(j)}{since(j.since)}</li>)}</ul>}
        {site && <OnSite site={site} />}
        {p.jobs.length > 0 && p.also_approved.length > 0 && <p className="text-xs text-muted-foreground">Also approved for {p.also_approved.join(", ")}; that approval stays on record.</p>}
        {p.jobs.length > 0 && !site && <p className="text-xs text-muted-foreground">Moving unassigns them from the other job. Their hours and history stay, and they are not texted.</p>}
        <DialogFooter className="gap-2 sm:gap-2">
          {cancel}
          {p.jobs.length === 0 ? <Button onClick={() => finish(true)}>Approve here</Button> : (
            <>
              <Button variant="outline" onClick={() => finish(true)}>Keep both</Button>
              {!site && <Button disabled={picked.length === 0} onClick={() => finish(false)}>Move here</Button>}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
