import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Calendar, ChevronRight, Loader2, MapPin, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { SEO } from "@/components/SEO";
import { withSource } from "@/lib/applySource";

type OpenPosting = {
  id: string; public_token: string;
  project_task_orders: { title: string | null; location_address: string | null; start_at: string | null; headcount_needed: number | null } | null;
};

const shortLocation = (addr?: string | null) => {
  const parts = (addr || "").split(",").map((s) => s.trim()).filter(Boolean);
  return parts.length >= 2 ? `${parts[parts.length - 2]}, ${parts[parts.length - 1].split(" ")[0]}` : addr || "";
};

/** Public list of open jobs. A referral link (?ref=CODE) lands here and the code follows the applicant into the form. */
export default function OpenJobs() {
  const [params] = useSearchParams();
  const ref = (params.get("ref") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const src = ref ? "referral" : (params.get("src") || "website").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30);

  // Same dark brand look as the application form.
  useEffect(() => {
    const root = document.documentElement;
    const hadDark = root.classList.contains("dark");
    const hadLight = root.classList.contains("light");
    root.classList.remove("light");
    root.classList.add("dark");
    return () => { if (!hadDark) root.classList.remove("dark"); if (hadLight) root.classList.add("light"); };
  }, []);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["open-public-postings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("job_postings")
        .select("id, public_token, project_task_orders(title, location_address, start_at, headcount_needed)")
        .eq("is_open", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as OpenPosting[];
    },
  });

  return (
    <>
      <SEO title="Open jobs — Fairfield Response Group" description="Deployment and disaster-response work. Apply in 2 minutes." />
      <div className="min-h-screen bg-muted/30 px-4 py-8">
        <main className="mx-auto max-w-2xl space-y-4">
          <header className="space-y-1">
            <h1 className="text-2xl font-bold">Open jobs / Trabajos disponibles</h1>
            <p className="text-sm text-muted-foreground">
              {ref ? "A Fairfield crew member invited you. Pick a job to apply. / Un compañero de Fairfield te invitó. Elige un trabajo para aplicar." : "Pick a job to apply. It takes about 2 minutes. / Elige un trabajo. Toma unos 2 minutos."}
            </p>
          </header>
          {isLoading ? (
            <div className="flex justify-center py-10 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : isError ? (
            <p className="text-sm text-muted-foreground">We couldn't load the jobs. Please refresh. / No pudimos cargar los trabajos. Actualiza la página.</p>
          ) : !data?.length ? (
            <p className="rounded-md border p-4 text-sm text-muted-foreground">No open jobs right now. Check back soon. / No hay trabajos abiertos por ahora. Vuelve pronto.</p>
          ) : (
            <ul className="space-y-3">
              {data.map((p) => {
                const t = p.project_task_orders;
                const loc = shortLocation(t?.location_address);
                return (
                  <li key={p.id}>
                    <Link to={withSource(`/apply/${p.public_token}`, src, ref || null)} className="block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <Card className="transition-colors hover:bg-accent/40">
                        <CardContent className="flex min-h-16 items-center gap-3 p-4">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-semibold leading-snug">{t?.title || "Open position"}</div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              {loc && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{loc}</span>}
                              {t?.start_at && <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />Starts {format(new Date(t.start_at), "MMM d")}</span>}
                              {!!t?.headcount_needed && <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{t.headcount_needed} opening{t.headcount_needed === 1 ? "" : "s"}</span>}
                            </div>
                          </div>
                          <span className="flex shrink-0 items-center text-sm font-medium text-primary">Apply<ChevronRight className="h-4 w-4" /></span>
                        </CardContent>
                      </Card>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </main>
      </div>
    </>
  );
}
