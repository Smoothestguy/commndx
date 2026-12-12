import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { AGENCY_HOURS_ACTIONS, agencyWeekNote, filterInvoices, payStatus, pendingActions, questionProblem, statementBlock, trackerSummary, weekStatus } from "./agencyInvoices";
import { weekRangeUS } from "./emailTemplates";

const inv = (o = {}) => ({ id: "i", status: "approved", total: 660, paid_amount: 0, balance: 660, project_id: "p1", week_start: "2026-11-30", payments: [], ...o });

describe("FRG adds and approves all hours; the agency only reads", () => {
  const src = (p) => readFileSync(p, "utf8");
  test("an agency login can only view, download and ask", () => {
    expect([...AGENCY_HOURS_ACTIONS]).toEqual(["view", "download", "question"]);
  });
  test("the portal has no control or call that adds, edits, approves or disputes time, or submits an invoice", () => {
    const portal = ["src/components/agency-portal/AgencyHoursCard.tsx", "src/components/agency-portal/WeekStatementView.tsx", "src/components/agency-portal/InvoiceTracker.tsx", "src/components/agency-portal/LineReview.tsx",
      "src/pages/agency-portal/AgencyInvoices.tsx", "src/pages/agency-portal/AgencyHours.tsx", "src/pages/agency-portal/AgencyTaskOrderPage.tsx", "src/hooks/useAgencyPortal.ts"].map(src).join("\n");
    for (const gone of ["agency_week_review", "agency_invoice_submit", "agency_week_resolve", "Approve all remaining", "Send dispute", "Submit invoice", ">Dispute<", ">Approve<"]) expect([gone, portal.includes(gone)]).toEqual([gone, false]);
    const card = src("src/components/agency-portal/AgencyHoursCard.tsx");
    expect(card).toContain("Question about these hours");
    expect(card).toContain("Download statement");
    expect(card).toContain("View statement");
  });
  test("the server refuses both old actions for every agency role and takes them off the portal allow-list", () => {
    const sql = src("drizzle/migrations/0203_frg_owns_all_hours.sql");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.agency_week_review(uuid, date, uuid, text, text) FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.agency_invoice_submit(uuid, date, text, numeric) FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("DELETE FROM public.agency_portal_allowed_calls WHERE fn IN ('agency_week_review', 'agency_invoice_submit')");
    expect(sql).toContain("('agency_hours_question', 'agency_coordinator')");
    const gen = sql.split("FUNCTION public.agency_statement_generate")[1].split("$function$;")[0];
    expect(gen).toContain("public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')");
    expect(gen).not.toContain("agency_vendor_for");
    const ask = sql.split("FUNCTION public.agency_hours_question")[1].split("$function$;")[0];
    for (const t of ["UPDATE ", "time_entries", "visit_personnel", "agency_week_reviews"]) expect([t, ask.includes(t)]).toEqual([t, false]);
    expect(ask).toContain("_agency_staff_bell");
  });
  test("FRG creates the statement only from approved hours, once per week, after the week ends", () => {
    const w = { week_over: true, pending_hours: 0, total: 660, invoice: null };
    expect(statementBlock(w)).toBeNull();
    expect(statementBlock({ ...w, week_over: false })).toBe("The week is not over yet.");
    expect(statementBlock({ ...w, pending_hours: 8 })).toContain("8 hours still waiting");
    expect(statementBlock({ ...w, total: 0 })).toContain("no approved hours");
    expect(statementBlock({ ...w, invoice: { status: "submitted" } })).toContain("waiting for admin approval");
    expect(statementBlock({ ...w, invoice: { status: "declined" } })).toBeNull(); // a cancelled statement can be created again
  });
  test("a question needs real text and never offers an edit", () => {
    expect(questionProblem("  ok ")).toBe("Write your question first.");
    expect(questionProblem("Tuesday shows 8 hours, he worked 10")).toBeNull();
    expect(questionProblem("x".repeat(501))).toContain("500");
    expect(agencyWeekNote({ published: false, pending_hours: 0, hours: 16, invoice: null })).toContain("recorded and approved by Fairfield Response Group");
    expect(agencyWeekNote({ published: true, pending_hours: 0, hours: 16, invoice: { status: "submitted" } })).toContain("is approving it");
  });
});

describe("agency invoice tracker", () => {
  const rows = [inv(), inv({ id: "b", paid_amount: 100, balance: 560, week_start: "2026-11-23" }), inv({ id: "c", paid_amount: 660, balance: 0, project_id: "p2" }),
    inv({ id: "d", status: "submitted", total: 450, balance: 0 }), inv({ id: "e", status: "declined", total: 99, balance: 0 })];
  test("summary cards", () => {
    expect(trackerSummary(rows)).toEqual({ overdueCount: 0, totalApproved: 1980, paid: 760, unpaidCount: 2, pendingApproval: 450, pendingCount: 1, outstanding: 1220 });
  });
  test("payment status and filters", () => {
    expect(rows.map(payStatus)).toEqual(["unpaid", "partial", "paid", null, null]);
    expect(filterInvoices(rows, { payment: "partial" }).map((i) => i.id)).toEqual(["b"]);
    expect(filterInvoices(rows, { project: "p2" }).map((i) => i.id)).toEqual(["c"]);
    expect(filterInvoices(rows, { week: "2026-11-23", approval: "approved" }).map((i) => i.id)).toEqual(["b"]);
  });
  test("nothing ever waits on the agency; FRG creates and approves", () => {
    const weeks = [{ pending_hours: 4, ready: false, invoice: null }, { pending_hours: 0, ready: true, invoice: null }, { pending_hours: 0, ready: true, invoice: { status: "submitted" } }, { pending_hours: 0, ready: false, invoice: null }];
    expect(pendingActions(rows, weeks, "agency")).toBe(0);
    expect(pendingActions(rows, weeks, "staff")).toBe(3); // two weeks to finish or create, one statement to approve
    expect(weekStatus(weeks[1]).label).toBe("Statement not created yet");
    expect(weeks.map((w) => weekStatus(w).waitingOn)).toEqual(["ff", "ff", "ff", null]);
  });
  test("week range reads like the owner's example", () => {
    expect(weekRangeUS("2026-11-30")).toBe("11/30/2026 – 12/6/2026");
  });
});

describe("agency invoice approved email", () => {
  test("subject and details match the owner's wording, with the report button", async () => {
    const { renderEmail } = await import("./emailTemplates");
    const r = renderEmail("agency_invoice_approved", "en", null, { agency: "DOM SOLUTIONS", project: "November FL Flood", site: "5052", week_range: weekRangeUS("2026-11-30"),
      invoice_number: "AINV-0007", approved_by: "Jaime Garcia", link: "https://example.test/vendor/agency/invoices?invoice=1" });
    expect(r.subject).toBe("Subcontractor Invoice Approved — DOM SOLUTIONS (11/30/2026 – 12/6/2026)");
    for (const piece of ["Subcontractor: DOM SOLUTIONS", "Project: November FL Flood", "Week: 11/30/2026 – 12/6/2026", "Invoice number: AINV-0007", "Approved by: Jaime Garcia", "View Approved Report:"]) expect(r.text).toContain(piece);
    expect(r.html).toContain('href="https://example.test/vendor/agency/invoices?invoice=1"');
  });
});
