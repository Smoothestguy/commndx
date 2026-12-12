import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// The badge needs the app's query client to render, so the rule is checked on the source: one look, used everywhere.
const src = (p) => readFileSync(p, "utf8");
describe("agency badge", () => {
  test("there is one badge look, and the older chip reuses it", () => {
    const badge = src("src/components/personnel/AgencyBadge.tsx");
    expect(badge).toContain("border-agency/50 bg-agency/15");
    expect(badge).toContain("text-agency");
    expect(badge).toContain('data-testid="agency-badge"');
    expect(src("src/components/personnel/AgencyChip.tsx")).toContain("<AgencyBadge name={name} />");
    expect(src("src/index.css")).toContain("--agency:");
  });
  test("every screen that lists workers shows the badge", () => {
    for (const f of ["components/project-hub/SiteRoster.tsx", "components/personnel/PersonnelTable.tsx", "components/project-hub/LocationDayAttendance.tsx", "components/project-hub/DayConfirmationList.tsx",
      "components/project-hub/TimesheetView.tsx", "components/project-hub/ProjectTimeEntriesList.tsx", "components/time-tracking/WeeklyTimesheet.tsx", "components/time-tracking/WeeklyProjectSection.tsx",
      "components/time-tracking/TimeEntriesDataTable.tsx", "components/time-tracking/GroupedTimeTrackingTable.tsx", "components/time-tracking/ProjectTimeEntriesTable.tsx", "pages/TeamTimesheet.tsx",
      "components/signin/MissingSignatures.tsx", "components/signin/ShiftReviews.tsx", "pages/PersonnelDetail.tsx"])
      expect([f, src(`src/${f}`).includes("<AgencyBadge ")]).toEqual([f, true]);
  });
  test("pay runs, individual QuickBooks vendors and bills from time leave agency workers out, naming the agency", () => {
    const payroll = src("supabase/functions/generate-weekly-payroll/index.ts");
    expect(payroll).toContain('rpc("agency_personnel_among"');
    expect(payroll).toContain("agencySkipped");
    expect(src("supabase/functions/sync-personnel-to-quickbooks/index.ts")).toContain("works for the subcontractor ${agencyName}");
    expect(src("src/components/time-tracking/CreateVendorBillFromTimeDialog.tsx")).toContain("agencyPayBlock(b.name, b.agency");
    const sql = src("drizzle/migrations/0194_agency_comm_consents_and_pay_separation.sql");
    for (const t of ["personnel_payments", "personnel_expenses", "travel_trip_pay", "vendor_bills", "time_entries", "public.personnel "]) expect([t, sql.includes(`ON public.${t.replace("public.", "")}`)]).toEqual([t, true]);
    expect(sql).toContain("USING ERRCODE = 'AG001'");
  });
  test("a subcontractor worker is defined by the employer link, not a head count, and reimbursements are blocked too", () => {
    const sql = src("drizzle/migrations/0198_subcontractor_definition.sql");
    expect(sql).not.toMatch(/count\(\*\)\s*>\s*1/i);
    expect(sql).not.toMatch(/HAVING count/i);
    for (const f of ["personnel_kind(", "personnel_kinds(", "recruiting_blocked(", "vendors_page("]) expect([f, sql.split(`FUNCTION public.${f}`)[1]?.split("$function$;")[0].includes("_is_subcontractor_link(")]).toEqual([f, true]);
    expect(sql).toContain("BEFORE INSERT ON public.reimbursements");
    expect(sql).toContain("'A Fairfield reimbursement for them'");
    expect(sql).toContain("works for the subcontractor %");
  });
});
