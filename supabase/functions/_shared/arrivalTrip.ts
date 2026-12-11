// Reads for the arrival trip that several callers share.
// deno-lint-ignore no-explicit-any
type Db = any;
/** The person's latest saved commute to this site in minutes (arrival - departure of their last trip), or null. */
export async function savedCommute(db: Db, personnelId: string, locationId: string): Promise<number | null> {
  const r = await db.from('location_assignments').select('commute_minutes').eq('personnel_id', personnelId).eq('location_id', locationId).not('commute_minutes', 'is', null).order('commute_updated_at', { ascending: false }).limit(1);
  if (r.error) throw r.error;
  return r.data?.[0]?.commute_minutes ?? null;
}
