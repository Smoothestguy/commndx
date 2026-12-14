import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  ON_SITE_REFRESH_MS, PEOPLE_REFRESH_MS, pageAll,
  type MapApplicant, type MapPerson, type MapSite, type OpenEntry, type OpenStay,
} from "@/lib/staffingMap";

const PERSON_COLUMNS = "id,first_name,last_name,email,phone,photo_url,status,home_lat,home_lng,address,city,state,zip,geocoded_at,geocode_source,is_geocodable,applicant_id,rating";
const APPLICANT_COLUMNS = "id,first_name,last_name,email,phone,photo_url,status,home_lat,home_lng,address,city,state,home_zip,geocoded_at,geocode_source,is_geocodable,do_not_rehire,availability_status,available_from,availability_updated_at";

const pages = <T,>(build: () => any) => pageAll<T>(async (from, to) => {
  const { data, error } = await build().range(from, to);
  if (error) throw error;
  return (data ?? []) as T[];
});

/** Job sites with their project name. */
export function useMapSites() {
  return useQuery({
    queryKey: ["staffing-map", "sites"], staleTime: 5 * 60_000,
    queryFn: async (): Promise<MapSite[]> => {
      const rows = await pages<any>(() => supabase.from("project_locations").select("id,project_id,name,status,lat,lng,address,city,state,projects(name)").order("id"));
      return rows.map((r) => ({ id: r.id, project_id: r.project_id, project_name: r.projects?.name ?? null, name: r.name, status: r.status, lat: r.lat, lng: r.lng, address: r.address, city: r.city, state: r.state }));
    },
  });
}

/** Everyone, read in pages of 1,000 (so nobody is cut off), refreshed every 10 minutes while the tab is visible. */
export function useMapPeople() {
  return useQuery({
    queryKey: ["staffing-map", "people"], staleTime: PEOPLE_REFRESH_MS / 2, refetchInterval: PEOPLE_REFRESH_MS, refetchIntervalInBackground: false,
    queryFn: async () => {
      const [personnel, applicants] = await Promise.all([
        pages<MapPerson>(() => supabase.from("personnel").select(PERSON_COLUMNS).is("deleted_at", null).is("merged_into_id", null).order("id")),
        pages<MapApplicant>(() => supabase.from("applicants").select(APPLICANT_COLUMNS).is("merged_into_id", null).order("id")),
      ]);
      return { personnel, applicants, at: Date.now() };
    },
  });
}

/** Open clock-ins and open site sign-ins, refreshed every 2 minutes while the tab is visible. */
export function useMapOnSite() {
  return useQuery({
    queryKey: ["staffing-map", "on-site"], staleTime: ON_SITE_REFRESH_MS / 2, refetchInterval: ON_SITE_REFRESH_MS, refetchIntervalInBackground: false,
    queryFn: async () => {
      const [entryRows, stays] = await Promise.all([
        pages<any>(() => supabase.from("time_entries")
          .select("id,personnel_id,project_id,location_id,clock_in_at,clock_in_lat,clock_in_lng,last_location_lat,last_location_lng,last_location_check_at,is_on_lunch,projects(name)")
          .is("voided_at", null).is("clock_out_at", null).not("clock_in_at", "is", null).order("id")),
        pages<OpenStay>(() => (supabase as any).from("personnel_location_trail")
          .select("visit_personnel_id,personnel_id,first_name,last_name,location_id,location_name,project_id,in_at").is("out_at", null).order("in_at", { ascending: false })),
      ]);
      const entries: OpenEntry[] = entryRows.map((e) => ({ ...e, project_name: e.projects?.name ?? null }));
      // Only for clock-ins that carry neither a position nor a site: where is that person assigned?
      const lost = entries.filter((e) => e.personnel_id && !e.location_id && e.last_location_lat == null && e.clock_in_lat == null).map((e) => e.personnel_id as string);
      const assignedSite: Record<string, string> = {};
      if (lost.length) {
        const { data, error } = await supabase.from("location_assignments").select("personnel_id,location_id,assigned_at").eq("status", "active").in("personnel_id", lost).order("assigned_at", { ascending: true });
        if (error) throw error;
        for (const a of (data ?? []) as { personnel_id: string; location_id: string }[]) assignedSite[a.personnel_id] = a.location_id;
      }
      return { entries, stays, assignedSite, at: Date.now() };
    },
  });
}
