import { useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useStalePostings } from "@/hooks/useStalePostings";
import { StaleCleanupDialog } from "./StaleCleanupDialog";

/** Job Postings page: closed postings that still hold pending applicants older than 14 days. */
export function StaleApplicationsCard() {
  const { data = [] } = useStalePostings();
  const [open, setOpen] = useState<{ id: string; title: string } | null>(null);
  if (data.length === 0) return null;
  const total = data.reduce((s, p) => s + p.stale_count, 0);
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><Eraser className="h-5 w-5 text-muted-foreground" />Stale applications</CardTitle>
        <CardDescription>{total} pending applicant{total === 1 ? "" : "s"} on {data.length} closed posting{data.length === 1 ? "" : "s"}, waiting more than 14 days.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {data.map((p) => (
            <li key={p.posting_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{p.title}</p>
                <p className="truncate text-xs text-muted-foreground">{p.project_name || "No project"} · closed</p>
              </div>
              <Button size="sm" variant="outline" className="h-9" onClick={() => setOpen({ id: p.posting_id, title: p.title })}>
                Clean up {p.stale_count} stale applicant{p.stale_count === 1 ? "" : "s"}
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
      <StaleCleanupDialog postingId={open?.id ?? null} title={open?.title} onClose={() => setOpen(null)} />
    </Card>
  );
}
