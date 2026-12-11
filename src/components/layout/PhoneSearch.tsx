import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const MANAGER_DESTINATIONS = [
  { label: "Projects", path: "/projects" },
  { label: "Applicants / Recruiting", path: "/staffing/applications" },
  { label: "Locations", path: "/locations" },
  { label: "Workforce", path: "/personnel" },
  { label: "Time", path: "/time-tracking" },
  { label: "Approvals", path: "/approvals" },
  { label: "Messages", path: "/messages" },
  { label: "Event Manager", path: "/events" },
  { label: "Settings", path: "/settings" },
];

type Hit = { key: string; label: string; detail: string; path: string };
const clean = (s: string) => s.replace(/[%,()*"\\]/g, "");

/** Phone search: sections by name, and for managers also a project, location or person by name. */
export function PhoneSearch({ open, onOpenChange, manager, sites }: { open: boolean; onOpenChange: (open: boolean) => void; manager: boolean; sites: { label: string; path: string }[] }) {
  const navigate = useNavigate();
  const [term, setTerm] = useState(""), [settled, setSettled] = useState("");
  useEffect(() => { const t = setTimeout(() => setSettled(clean(term.trim())), 300); return () => clearTimeout(t); }, [term]);
  useEffect(() => { if (!open) setTerm(""); }, [open]);
  const destinations = (manager ? MANAGER_DESTINATIONS : sites).filter((d) => d.label.toLowerCase().includes(term.trim().toLowerCase()));
  const names = useQuery({
    queryKey: ["phone-search", settled], enabled: open && manager && settled.length >= 2, staleTime: 30000,
    queryFn: async (): Promise<Hit[]> => {
      const words = settled.split(/\s+/).filter(Boolean).slice(0, 3);
      let people = supabase.from("personnel").select("id,first_name,last_name,phone").limit(6);
      for (const w of words) people = people.or(`first_name.ilike.%${w}%,last_name.ilike.%${w}%,phone.ilike.%${w}%`);
      const [projects, locations, persons] = await Promise.all([
        supabase.from("projects").select("id,name").ilike("name", `%${settled}%`).order("name").limit(5),
        supabase.from("project_locations").select("id,name,project_id").ilike("name", `%${settled}%`).order("name").limit(5),
        people,
      ]);
      for (const r of [projects, locations, persons]) if (r.error) throw r.error;
      return [
        ...(projects.data ?? []).map((p) => ({ key: `p${p.id}`, label: p.name, detail: "Project", path: `/projects/${p.id}` })),
        ...(locations.data ?? []).map((l) => ({ key: `l${l.id}`, label: l.name, detail: "Location", path: `/projects/${l.project_id}/locations/${l.id}` })),
        ...(persons.data ?? []).map((p) => ({ key: `w${p.id}`, label: [p.first_name, p.last_name].filter(Boolean).join(" "), detail: p.phone || "Person", path: `/personnel/${p.id}` })),
      ];
    },
  });
  const go = (path: string) => { onOpenChange(false); navigate(path); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="phone-surface max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Search</DialogTitle></DialogHeader>
        <Input autoFocus aria-label="Search" placeholder={manager ? "Section, project, location or person" : "Your sites…"} value={term} onChange={(e) => setTerm(e.target.value)} />
        <div className="divide-y">
          {destinations.map((d) => <Button key={d.label} variant="ghost" className="h-12 w-full justify-between" onClick={() => go(d.path)}>{d.label}<ChevronRight className="h-4 w-4" /></Button>)}
          {(names.data ?? []).map((h) => <Button key={h.key} variant="ghost" className="h-auto min-h-12 w-full justify-between" onClick={() => go(h.path)}><span className="min-w-0 text-left"><span className="block truncate">{h.label}</span><span className="block text-xs text-muted-foreground">{h.detail}</span></span><ChevronRight className="h-4 w-4 shrink-0" /></Button>)}
        </div>
        {names.isFetching && <p className="text-xs text-muted-foreground">Searching…</p>}
        {names.error && <p role="alert" className="text-xs text-destructive">Names could not be searched right now.</p>}
        {manager && settled.length >= 2 && names.isSuccess && !names.data.length && !destinations.length && <p className="text-sm text-muted-foreground">No matches.</p>}
      </DialogContent>
    </Dialog>
  );
}
