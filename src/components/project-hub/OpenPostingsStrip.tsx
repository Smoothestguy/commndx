import { Link } from "react-router-dom";
import { Briefcase } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { postingHref, useOpenPostings } from "@/hooks/useOpenPostings";
import type { ProjectLocation } from "@/integrations/supabase/hooks/useProjectLocations";

/** Small per-site list of open postings on the project page. Approving happens in the Recruiting center, never here. */
export function OpenPostingsStrip({ projectId, locations, showEmpty = false }: { projectId: string; locations: ProjectLocation[]; showEmpty?: boolean }) {
  const { data: postings = [], isLoading } = useOpenPostings(projectId);
  if (isLoading) return null;
  if (postings.length === 0) return showEmpty ? <p className="text-sm text-muted-foreground">No open postings for this project. Start one from a site's Roster tab (Recruit for open slots) or in the <Link to="/staffing/applications" className="text-primary hover:underline">Recruiting center</Link>.</p> : null;
  const name = (id: string | null) => (id ? locations.find((l) => l.id === id)?.name ?? "Site" : "No site yet");
  return (
    <section aria-label="Open postings" className="rounded-md border bg-card">
      <h2 className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold"><Briefcase className="h-4 w-4 text-primary" />Open postings<Badge variant="secondary">{postings.length}</Badge></h2>
      <ul className="divide-y">
        {postings.map((p) => (
          <li key={p.id}>
            <Link to={postingHref(p.id)} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm hover:bg-muted/50">
              <span className={p.location_id ? "text-muted-foreground" : "text-warning"}>{name(p.location_id)}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
              <Badge variant={p.newCount ? "default" : "outline"}>{p.newCount} new</Badge>
              <Badge variant="outline">{p.approvedCount} approved</Badge>
              <span className="text-primary">Review →</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
