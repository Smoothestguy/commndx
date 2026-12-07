import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { groupActiveAssignments } from '@/lib/onProjects';

export const ON_PROJECTS_KEY = ['personnel-project-assignments', 'on-projects'];

async function pages<T>(run: (from: number) => PromiseLike<{ data: T[] | null; error: any }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await run(from);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < 500) return rows;
  }
}

/** Everyone's active, not-ended project and site assignments, grouped per person (read-only). */
export function usePersonnelActiveAssignments(enabled = true) {
  return useQuery({
    queryKey: ON_PROJECTS_KEY,
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const db = supabase as any;
      const [projectRows, locationRows] = await Promise.all([
        pages<any>(from => db.from('personnel_project_assignments')
          .select('id, personnel_id, project_id, projects:project_id(id, name, status, stage)')
          .eq('status', 'active').is('unassigned_at', null).order('id').range(from, from + 499)),
        pages<any>(from => db.from('location_assignments')
          .select('id, personnel_id, location_id, project_locations:location_id(id, name, status, project_id, projects:project_id(id, name, status, stage))')
          .eq('status', 'active').is('unassigned_at', null).order('id').range(from, from + 499)),
      ]);
      return groupActiveAssignments(projectRows, locationRows);
    },
  });
}
