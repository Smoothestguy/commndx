import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitMerge, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { movedSummary, overlapCount, personName, type MergeRow } from "@/lib/personnelMerge";

// Merge history on a person's profile (admins and managers). Only the owner's named duplicates are ever merged;
// this card never starts a merge. Admins can undo one: everything that moved goes back and both records are restored.
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "open");

export function MergeHistoryCard({ personnelId, canUndo }: { personnelId: string; canUndo: boolean }) {
  const qc = useQueryClient();
  const [undo, setUndo] = useState<MergeRow | null>(null);
  const q = useQuery({
    queryKey: ["personnel-merges", personnelId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("personnel_merges").select("id,primary_id,secondary_id,merged_at,reason,snapshot,undone_at")
        .or(`primary_id.eq.${personnelId},secondary_id.eq.${personnelId}`).order("merged_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as MergeRow[];
    },
  });
  const revert = useMutation({
    mutationFn: async (m: MergeRow) => { const { data, error } = await (supabase as any).rpc("personnel_merge_revert", { p_merge_id: m.id }); if (error) throw error; return data; },
    onSuccess: () => { toast.success("Merge undone. Both records are back as they were."); setUndo(null); for (const k of ["personnel-merges", "personnel", "personnel-kinds", "project-people", "location-assignments"]) void qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e: any) => toast.error(e?.message || "Could not undo the merge"),
  });
  const rows = (q.data ?? []).filter((m) => !m.undone_at);
  if (!rows.length) return null;
  return (
    <Card data-testid="merge-history">
      <CardContent className="space-y-3 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold"><GitMerge className="h-4 w-4 text-primary" />Merged records</p>
        <ul className="space-y-3">
          {rows.map((m) => {
            const isPrimary = m.primary_id === personnelId, s = m.snapshot ?? {};
            const other = isPrimary ? s.secondary_before : s.primary_before, otherId = isPrimary ? m.secondary_id : m.primary_id;
            const moved = movedSummary(s), over = overlapCount(s);
            const ended = (s.ended_duplicates?.location_assignments?.length ?? 0) + (s.ended_duplicates?.personnel_project_assignments?.length ?? 0);
            return (
              <li key={m.id} className="space-y-1.5 rounded-md border p-3 text-sm" data-testid="merge-row">
                <p className="break-words">
                  {isPrimary ? <>Duplicate record <Link to={`/personnel/${otherId}`} className="font-medium text-primary hover:underline">{personName(other)}{other?.personnel_number ? ` (${other.personnel_number})` : ""}</Link> was merged into this one</>
                    : <>This record is archived. It was merged into <Link to={`/personnel/${otherId}`} className="font-medium text-primary hover:underline">{personName(other)}{other?.personnel_number ? ` (${other.personnel_number})` : ""}</Link></>}
                  {" "}on {new Date(m.merged_at).toLocaleDateString()}.
                </p>
                {moved.length > 0 && <p className="text-muted-foreground">Moved: {moved.map((x) => `${x.count} ${x.label}`).join(" · ")}</p>}
                {ended > 0 && <p className="text-muted-foreground">{ended} duplicate roster {ended === 1 ? "entry" : "entries"} ended on the archived record (the person is on each roster once).</p>}
                {s.primary_after?.alt_phone || s.primary_after?.alt_email ? <p className="text-muted-foreground">Both contacts kept. Alternate: {[s.primary_after?.alt_phone, s.primary_after?.alt_email].filter(Boolean).join(" · ")}</p> : null}
                {over > 0 && <div className="rounded-md border border-warning/50 bg-warning/10 p-2" data-testid="merge-overlaps">
                  <p className="font-medium"><Badge variant="outline" className="mr-2 border-warning/60 text-warning">Review</Badge>{over} overlapping time {over === 1 ? "record was" : "records were"} not moved or added up. They stay on the archived record.</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                    {(s.overlaps?.stays ?? []).map((o, i) => <li key={`s${i}`}>Visit {when(o.secondary_in)} to {when(o.secondary_out)} overlaps the kept record's visit {when(o.primary_in)} to {when(o.primary_out)}</li>)}
                    {(s.overlaps?.hours_only ?? []).map((o, i) => <li key={`h${i}`}>{o.entry_date}: {o.secondary_hours} h on the archived record and {o.primary_hours} h on the kept record</li>)}
                  </ul>
                </div>}
                {canUndo && <Button size="sm" variant="outline" className="h-9" onClick={() => setUndo(m)} data-testid="undo-merge"><Undo2 className="mr-2 h-4 w-4" />Undo merge</Button>}
              </li>
            );
          })}
        </ul>
      </CardContent>
      <AlertDialog open={!!undo} onOpenChange={(v) => { if (!v && !revert.isPending) setUndo(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Undo this merge?</AlertDialogTitle>
            <AlertDialogDescription>Everything that was moved goes back to the archived record, both records get their own phone, email and status back, and nobody is contacted. Records added after the merge stay where they are.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={revert.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={revert.isPending} onClick={(e) => { e.preventDefault(); if (undo) revert.mutate(undo); }}>{revert.isPending ? "Undoing…" : "Undo merge"}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
