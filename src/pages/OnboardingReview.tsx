import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { PageLayout } from "@/components/layout/PageLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { PersonnelAvatar } from "@/components/personnel/PersonnelAvatar";
import { AgencyBadge } from "@/components/personnel/AgencyBadge";
import { OnboardingReviewPanel } from "@/components/personnel/OnboardingReviewPanel";
import { useUserRole } from "@/hooks/useUserRole";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useUpdatePersonnel } from "@/integrations/supabase/hooks/usePersonnel";
import { useOnboardingReviewExtras, useOnboardingReviewList } from "@/integrations/supabase/hooks/useOnboardingReview";
import { usePersonKinds } from "@/lib/personKind";
import { cn } from "@/lib/utils";
import {
  FLAG_LABEL, REVIEW_COUNT_KEY, REVIEW_LIST_KEY, afterRemoval, markOnboardingNotificationsRead, neighbourId, reviewFlags, reviewQueue, skipTo,
  type ReviewWorker,
} from "@/lib/onboardingReview";

const NONE = { docs: [], w9s: [] };
const TITLE = "Onboarding Review";
const DESCRIPTION = "Workers who finished onboarding and still need their Form I-9 recorded.";

function Queue() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const list = useOnboardingReviewList();
  const update = useUpdatePersonnel();
  const kinds = usePersonKinds().data;
  const [includeInactive, setIncludeInactive] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Rows leave the list the moment "Complete" is pressed and come back only if the save fails.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  const all = list.data ?? [];
  const rows = useMemo(() => reviewQueue(all, { includeInactive, hidden }), [all, includeInactive, hidden]);
  const ids = useMemo(() => rows.map((r) => r.id), [rows]);
  const extras = useOnboardingReviewExtras(useMemo(() => all.map((r) => r.id), [all])).data;
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const isAgency = (id: string) => kinds?.[id]?.kind === "agency";
  const flagsOf = (w: ReviewWorker) => reviewFlags(w, (extras?.[w.id] ?? NONE).docs, (extras?.[w.id] ?? NONE).w9s);
  const inactiveCount = useMemo(() => reviewQueue(all, { includeInactive: true, hidden }).length - reviewQueue(all, { hidden }).length, [all, hidden]);

  const bumpBadge = (by: number) => qc.setQueryData<number>(REVIEW_COUNT_KEY, (n) => (typeof n === "number" ? Math.max(0, n + by) : n));

  const complete = useCallback(async (worker: ReviewWorker, updates: Record<string, string | null>) => {
    const next = afterRemoval(ids, worker.id);
    setHidden((h) => new Set(h).add(worker.id));
    setSelectedId(next);
    if (worker.status === "active") bumpBadge(-1);
    try {
      await update.mutateAsync({ id: worker.id, updates: updates as never });
    } catch {
      // The save hook already explained the failure; put the worker back exactly where they were.
      setHidden((h) => { const n = new Set(h); n.delete(worker.id); return n; });
      if (worker.status === "active") bumpBadge(1);
      setSelectedId(worker.id);
      return;
    }
    qc.setQueryData<ReviewWorker[]>(REVIEW_LIST_KEY, (old) => old?.filter((r) => r.id !== worker.id));
    try {
      const marked = user ? await markOnboardingNotificationsRead(supabase as never, user.id, worker.id) : 0;
      if (marked > 0) {
        qc.invalidateQueries({ queryKey: ["admin-notifications", user?.id] });
        qc.invalidateQueries({ queryKey: ["admin-notifications-unread-count", user?.id] });
      }
    } catch {
      toast.warning("I-9 saved. Their notifications could not be marked as read.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, user, update, qc]);

  const skip = useCallback((worker: ReviewWorker) => setSelectedId(skipTo(ids, worker.id)), [ids]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input,textarea,select,[contenteditable="true"],[role="combobox"],[role="listbox"],[role="option"],[role="dialog"]:not([data-testid="onboarding-review-panel"])')) return;
      const step = e.key === "j" || e.key === "J" || e.key === "ArrowDown" ? 1 : e.key === "k" || e.key === "K" || e.key === "ArrowUp" ? -1 : 0;
      if (!step || !ids.length) return;
      e.preventDefault();
      setSelectedId((cur) => neighbourId(ids, cur && ids.includes(cur) ? cur : null, step as 1 | -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids]);

  useEffect(() => {
    if (selectedId) document.querySelector(`[data-review-row="${selectedId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  return (
    <PageLayout title={TITLE} description={DESCRIPTION}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground" data-testid="review-count">{list.isLoading ? "Loading…" : `${rows.length} waiting`}</p>
        <div className="ml-auto flex items-center gap-2">
          <Switch id="review-include-inactive" checked={includeInactive} onCheckedChange={setIncludeInactive} />
          <Label htmlFor="review-include-inactive" className="cursor-pointer text-sm">Include inactive / do not hire{inactiveCount ? ` (${inactiveCount})` : ""}</Label>
        </div>
      </div>

      {list.isError ? (
        <p className="text-sm text-destructive">The queue could not be loaded. <button className="underline" onClick={() => list.refetch()}>Try again</button></p>
      ) : list.isLoading ? (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-11 w-full" />)}</div>
      ) : rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">Nobody is waiting for review.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">Photo</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Number</TableHead>
                <TableHead>Completed</TableHead>
                <TableHead className="text-right">Documents</TableHead>
                <TableHead>Flags</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => {
                const flags = flagsOf(w);
                return (
                  <TableRow key={w.id} data-review-row={w.id} tabIndex={0} aria-selected={w.id === selectedId}
                    onClick={() => setSelectedId(w.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" && w.id !== selectedId) { e.preventDefault(); setSelectedId(w.id); } }}
                    className={cn("cursor-pointer", w.id === selectedId && "bg-muted")}>
                    <TableCell className="py-1.5"><PersonnelAvatar photoUrl={w.photo_url} firstName={w.first_name} lastName={w.last_name} size="sm" /></TableCell>
                    <TableCell className="py-1.5 font-medium">
                      <span className="mr-2">{w.first_name} {w.last_name}</span><AgencyBadge personId={w.id} />
                      {w.status !== "active" && <Badge variant="destructive" className="ml-1 px-1.5 py-0 text-[10px]">{(w.status ?? "").replace(/_/g, " ")}</Badge>}
                    </TableCell>
                    <TableCell className="py-1.5 tabular-nums">{w.personnel_number || "—"}</TableCell>
                    <TableCell className="py-1.5 whitespace-nowrap">{w.onboarding_completed_at ? format(new Date(w.onboarding_completed_at), "MMM d, yyyy") : "—"}</TableCell>
                    <TableCell className="py-1.5 text-right tabular-nums">{extras ? (extras[w.id] ?? NONE).docs.length : "…"}</TableCell>
                    <TableCell className="py-1.5">
                      {!extras ? <span className="text-muted-foreground">…</span>
                        : isAgency(w.id) ? <span className="text-xs text-muted-foreground">Subcontractor worker</span>
                        : flags.length === 0 ? <span className="text-xs text-muted-foreground">None</span>
                        : <span className="flex flex-wrap gap-1">{flags.map((f) => <Badge key={f} variant="outline" className="px-1.5 py-0 text-[10px]">{FLAG_LABEL[f]}</Badge>)}</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <OnboardingReviewPanel
        worker={selected}
        docs={selected ? (extras?.[selected.id] ?? NONE).docs : []}
        w9s={selected ? (extras?.[selected.id] ?? NONE).w9s : []}
        flags={selected ? flagsOf(selected) : []}
        isAgency={selected ? isAgency(selected.id) : false}
        position={selected ? `${ids.indexOf(selected.id) + 1} of ${ids.length}` : ""}
        onComplete={complete} onSkip={skip} onClose={() => setSelectedId(null)}
      />
    </PageLayout>
  );
}

export default function OnboardingReview() {
  const { isAdmin, isManager, loading } = useUserRole();
  if (loading) return <PageLayout title={TITLE}><p className="text-sm text-muted-foreground">Loading…</p></PageLayout>;
  if (!isAdmin && !isManager) return <Navigate to="/" replace />;
  return <Queue />;
}
