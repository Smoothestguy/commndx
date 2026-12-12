import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useUserRole } from "@/hooks/useUserRole";

type Item = { id: string; entity_type: "personnel" | "applicant"; entity_id: string; last_activity: string | null; flagged_at: string; reason: string | null; name: string };

/**
 * Settings → Recruiting (admins): face photos flagged once a month for people with no work or applications in
 * 12 months. Nothing is deleted automatically — an admin deletes the photo or keeps it for another year.
 */
export function BiometricReviewCard() {
  const { isAdmin } = useUserRole();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["biometric-review"], enabled: isAdmin,
    queryFn: async (): Promise<Item[]> => {
      const { data, error } = await (supabase.from("biometric_review_items" as any) as any).select("id, entity_type, entity_id, last_activity, flagged_at, reason").is("resolved_at", null).order("flagged_at").limit(200);
      if (error) throw error;
      const rows = (data ?? []) as Omit<Item, "name">[];
      const names: Record<string, string> = {};
      for (const [type, table] of [["personnel", "personnel"], ["applicant", "applicants"]] as const) {
        const ids = rows.filter((r) => r.entity_type === type).map((r) => r.entity_id);
        if (!ids.length) continue;
        const res = await (supabase.from(table) as any).select("id, first_name, last_name").in("id", ids);
        if (res.error) throw res.error;
        for (const p of res.data ?? []) names[`${type}:${p.id}`] = [p.first_name, p.last_name].filter(Boolean).join(" ");
      }
      return rows.map((r) => ({ ...r, name: names[`${r.entity_type}:${r.entity_id}`] || "Unknown" }));
    },
  });
  const act = useMutation({
    mutationFn: async (v: { item: Item; action: "delete" | "keep" }) => {
      const body = v.action === "delete" ? { action: "delete", entity_type: v.item.entity_type, entity_id: v.item.entity_id } : { action: "keep", item_id: v.item.id };
      const { data, error } = await supabase.functions.invoke("biometric-data", { body });
      if (error || !data?.ok) throw new Error("The request could not be completed");
    },
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ["biometric-review"] }); toast.success(v.action === "delete" ? "Face photo deleted" : "Kept for another 12 months"); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!isAdmin) return null;
  const items = q.data ?? [];
  return (
    <section className="space-y-2 border-t pt-4" data-testid="biometric-review">
      <h3 className="text-sm font-medium">Face photos to review</h3>
      <p className="text-xs text-muted-foreground">On the 1st of each month, photos of people with no work or applications in 12 months are listed here. An agency worker who leaves or is removed from their agency is listed right away. Nothing is deleted until you choose.</p>
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.error ? <p role="alert" className="text-sm text-destructive">The list could not be loaded.</p>
        : items.length === 0 ? <p className="text-sm text-muted-foreground">Nothing to review.</p> : (
          <ul className="divide-y rounded-md border">
            {items.map((it) => (
              <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0">
                  {it.entity_type === "personnel" ? <Link className="font-medium underline-offset-2 hover:underline" to={`/personnel/${it.entity_id}`}>{it.name}</Link> : <span className="font-medium">{it.name}</span>}
                  <span className="text-muted-foreground"> · {it.entity_type === "personnel" ? "worker" : "applicant"} · {it.reason === "left_agency" ? "left or was removed from their agency · " : ""}last activity {it.last_activity ?? "none on file"}</span>
                </span>
                <span className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ item: it, action: "keep" })}>Keep</Button>
                  <Button size="sm" variant="outline" className="text-destructive" disabled={act.isPending}
                    onClick={() => { if (window.confirm(`Delete ${it.name}'s face photo? The file and every reference to it are removed and this is logged.`)) act.mutate({ item: it, action: "delete" }); }}>Delete photo</Button>
                </span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
