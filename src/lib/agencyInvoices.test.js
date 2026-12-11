import { describe, expect, test } from "bun:test";
import { filterInvoices, payStatus, pendingActions, reviewActions, trackerSummary, weekBlock, weekStatus } from "./agencyInvoices";
import { weekRangeUS } from "./emailTemplates";

const counts = (c = {}) => ({ to_review: 0, approved: 0, disputed: 0, resolved: 0, ...c });
const week = (o = {}) => ({ published: true, pending_hours: 0, total: 660, can_invoice: true, review: counts({ approved: 2 }), invoice: null, ...o });
const inv = (o = {}) => ({ id: "i", status: "approved", total: 660, paid_amount: 0, balance: 660, project_id: "p1", week_start: "2026-11-30", payments: [], ...o });

describe("agency weekly review", () => {
  test("submit works once every line is approved or its dispute is answered", () => {
    expect(weekBlock(week())).toBeNull();
    expect(weekBlock(week({ review: counts({ approved: 1, resolved: 1 }) }))).toBeNull();
  });
  test("an open dispute or unreviewed time blocks, and so does an unpublished week", () => {
    expect(weekBlock(week({ review: counts({ approved: 1, disputed: 1 }) }))).toContain("dispute is open");
    expect(weekBlock(week({ review: counts({ approved: 1, to_review: 1 }) }))).toContain("1 left");
    expect(weekBlock(week({ published: false }))).toContain("not published");
  });
  test("a declined invoice can be submitted again; a live one cannot", () => {
    expect(weekBlock(week({ invoice: { status: "declined" } }))).toBeNull();
    expect(weekBlock(week({ invoice: { status: "submitted" } }))).toContain("was invoiced");
  });
  test("a dispute can always be undone or approved until the week is invoiced", () => {
    expect(reviewActions("disputed", false)).toEqual(["undo", "approve"]);
    expect(reviewActions("resolved", false)).toContain("approve");
    expect(reviewActions("disputed", true)).toEqual([]);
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
  test("pending actions count what waits on the viewer", () => {
    const weeks = [{ review: counts({ to_review: 2 }), ready: false, invoice: null }, { review: counts({ approved: 1, disputed: 1 }), ready: false, invoice: null },
      { review: counts({ approved: 2 }), ready: true, invoice: null }, { review: counts({ approved: 2 }), ready: true, invoice: { status: "submitted" } }];
    expect(pendingActions(rows, weeks, "agency")).toBe(2);
    expect(pendingActions(rows, weeks, "staff")).toBe(2);
    expect(weekStatus(weeks[2]).label).toBe("Ready to invoice");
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
