import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useUserRole } from "@/hooks/useUserRole";
import { useRecruitingMetrics, type RecruitingMetricRow } from "@/integrations/supabase/hooks/useRecruitingMetrics";
import { daysLabel, hoursLabel, METRIC_HELP, pct } from "@/lib/recruitingMetrics";
import { sourceLabel } from "@/lib/applySource";

function Tiles({ m }: { m: RecruitingMetricRow }) {
  const tiles = [
    { label: "Applications", value: String(m.applications ?? 0), sub: `${m.approved ?? 0} approved` },
    { label: "First action", value: hoursLabel(m.median_hours_to_first_action), sub: `${m.actioned ?? 0} answered`, help: METRIC_HELP.first_action },
    { label: "Approve rate", value: pct(m.approve_rate), sub: `${m.approved ?? 0} of ${m.applications ?? 0}`, help: METRIC_HELP.approve },
    { label: "Time to fill", value: daysLabel(m.median_days_to_fill), sub: `${m.postings_filled ?? 0} of ${m.postings ?? 0} postings filled`, help: METRIC_HELP.fill },
    { label: "Day-1 show-up", value: pct(m.show_rate), sub: `${m.showed ?? 0} of ${m.assigned ?? 0} assigned`, help: METRIC_HELP.show },
    { label: "30-day retention", value: pct(m.retention_rate), sub: `${m.retained ?? 0} of ${m.retention_eligible ?? 0}`, help: METRIC_HELP.retention },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-md border bg-muted/30 px-3 py-2" title={t.help}>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t.label}</dt>
          <dd className="text-lg font-semibold tabular-nums leading-tight">{t.value}</dd>
          <dd className="truncate text-[11px] text-muted-foreground">{t.sub}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Project Recruiting header: totals for the project, per-posting rows on demand. */
export function ProjectRecruitingMetrics({ projectId }: { projectId: string }) {
  const { isAdmin, isManager } = useUserRole();
  const allowed = isAdmin || isManager;
  const { data, isLoading, isError } = useRecruitingMetrics({ projectId, enabled: allowed });
  if (!allowed) return null;
  if (isLoading) return <Skeleton className="h-16 w-full" />;
  if (isError || !data?.overall) return null;
  if (!data.overall.applications) return null;
  return (
    <div className="space-y-2" data-testid="project-recruiting-metrics">
      <Tiles m={data.overall} />
      {data.postings.length > 1 && (
        <Collapsible>
          <CollapsibleTrigger className="min-h-9 text-xs font-medium text-primary underline-offset-2 hover:underline">By posting</CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 pt-1">
            {data.postings.map((p) => (
              <div key={p.posting_id} className="space-y-1">
                <div className="truncate text-sm font-medium">{p.title || "Posting"}</div>
                <Tiles m={p} />
              </div>
            ))}
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

/** Job Postings page: company-wide numbers for the last 30 / 90 days, plus a by-source table. */
export function CompanyRecruitingMetricsCard() {
  const { isAdmin, isManager } = useUserRole();
  const allowed = isAdmin || isManager;
  const [days, setDays] = useState<30 | 90>(30);
  const { data, isLoading, isError } = useRecruitingMetrics({ days, enabled: allowed });
  if (!allowed) return null;
  return (
    <Card data-testid="company-recruiting-metrics">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base"><BarChart3 className="h-4 w-4 text-primary" />Recruiting results</CardTitle>
          <CardDescription>All postings, applications from the last {days} days.</CardDescription>
        </div>
        <div className="flex gap-1" role="group" aria-label="Period">
          {([30, 90] as const).map((d) => (
            <Button key={d} size="sm" variant={days === d ? "default" : "outline"} className="h-9" aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <Skeleton className="h-16 w-full" /> : isError || !data?.overall ? (
          <p className="text-sm text-muted-foreground">Results could not be loaded. Refresh to try again.</p>
        ) : (
          <>
            <Tiles m={data.overall} />
            <div className="space-y-1">
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">By source</div>
              {data.by_source.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No source data yet. Source tracking started with tagged links (QR, invites, job boards, referrals); this table fills in as new applications arrive. {data.unknown_source} application{data.unknown_source === 1 ? "" : "s"} in this period came in before tracking or through an untagged link.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th className="py-1.5 pr-3 font-medium">Source</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Applications</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Approved</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Approve %</th>
                        <th className="py-1.5 text-right font-medium">Show-up %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.by_source.map((s) => (
                        <tr key={s.source} className="border-b last:border-0">
                          <td className="py-1.5 pr-3">{sourceLabel(s.source)}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{s.applications}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{s.approved}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{pct(s.approve_rate)}</td>
                          <td className="py-1.5 text-right tabular-nums">{s.assigned > 0 ? pct((100 * s.showed) / s.assigned) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {data.unknown_source > 0 && <p className="pt-1 text-xs text-muted-foreground">{data.unknown_source} more with no recorded source (before tracking or an untagged link).</p>}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
