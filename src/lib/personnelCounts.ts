/** Totals for the People header cards from one list of statuses. */
export function countByStatus(rows: { status: string | null }[]) {
  const of = (status: string) => rows.filter((r) => r.status === status).length;
  return { total: rows.length, active: of("active"), inactive: of("inactive"), doNotHire: of("do_not_hire") };
}

