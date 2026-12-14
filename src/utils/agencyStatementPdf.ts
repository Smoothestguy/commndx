import type { jsPDF } from "jspdf";
import { money, otLine, weekDays, type WeekStatement } from "@/lib/agencyTaskOrder";
import { weekRangeUS } from "@/lib/emailTemplates";

export type StatementPdfInfo = { agency: string; number?: string | null; status: string; site?: string | null; project?: string | null; invoiceDate?: string | null; dueDate?: string | null; netDays?: number | null; paid?: number | null; balance?: number | null };
const hoursOf = (n: unknown) => (Number(n) ? String(Number(n)) : "-");
export const statementFileName = (number: string | null | undefined, weekStart: string) => `statement-${(number || "week").toLowerCase()}-${weekStart}.pdf`;

/** The weekly statement as a PDF: daily hours per person and the amounts at the agency task order rates. Hours only, never punch times or locations. */
export async function buildAgencyStatementPdf(s: WeekStatement, info: StatementPdfInfo): Promise<jsPDF> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" });
  const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight(), m = 40;
  const days = weekDays(s.week_start);
  const cols = [m, 200, ...days.map((_, i) => 330 + i * 34), 575, 620, 690]; // name, position, 7 days, hours, rate, total
  let y = m;
  const head = () => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(8);
    ["Person", "Position", ...days.map((d) => `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][days.indexOf(d)]} ${Number(d.slice(8))}`), "Hours", "Rate", "Total"].forEach((t, i) => doc.text(t, cols[i], y));
    y += 4; doc.setLineWidth(0.5); doc.line(m, y, pw - m, y); y += 12; doc.setFont("helvetica", "normal");
  };
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("Weekly statement", m, y); y += 18;
  doc.setFontSize(10); doc.text(info.agency, m, y); doc.setFont("helvetica", "normal"); doc.text("Prepared by Fairfield Response Group from its approved hours", pw - m, y, { align: "right" }); y += 14;
  doc.setFontSize(9);
  [[info.number ? `Statement ${info.number}` : null, `Week ${weekRangeUS(s.week_start)}`, `Task order ${s.number}${s.title ? ` · ${s.title}` : ""}`],
    [info.project, info.site, `Status: ${info.status}`],
    [info.invoiceDate ? `Statement date ${info.invoiceDate}` : null, info.netDays != null ? `Net ${info.netDays}` : null, info.dueDate ? `Due ${info.dueDate}` : null,
      info.paid != null ? `Paid ${money(info.paid)}` : null, info.balance != null ? `Balance ${money(info.balance)}` : null]]
    .map((r) => r.filter(Boolean).join("   ·   ")).filter(Boolean).forEach((line) => { doc.text(line, m, y); y += 12; });
  y += 8; head();
  doc.setFontSize(8);
  for (const l of s.lines.filter((x) => Number(x.hours) > 0)) {
    if (y > ph - 90) { doc.addPage(); y = m; head(); doc.setFontSize(8); }
    doc.text(doc.splitTextToSize(l.name, 150)[0], cols[0], y); doc.text(doc.splitTextToSize(l.position ?? "", 120)[0] ?? "", cols[1], y);
    days.forEach((d, i) => doc.text(hoursOf(l.days?.[d]), cols[2 + i], y));
    doc.text(String(Number(l.hours)), cols[9], y); doc.text(money(l.rate), cols[10], y); doc.text(money(l.total), cols[11], y); y += 10;
    doc.setTextColor(110);
    doc.text([`${l.regular_hours} regular`, Number(l.ot_hours) > 0 ? `${l.ot_hours} overtime at ${money(Number(l.rate) * Number(l.ot_multiplier))}` : null,
      Number(l.per_diem) > 0 ? `per diem ${l.days_worked} ${l.days_worked === 1 ? "day" : "days"} ${money(l.per_diem)}` : null, Number(l.lodging) > 0 ? `lodging ${money(l.lodging)}` : null].filter(Boolean).join(" · "), cols[0], y);
    doc.setTextColor(0); y += 14;
  }
  doc.line(m, y, pw - m, y); y += 14;
  doc.setFont("helvetica", "bold"); doc.setFontSize(10);
  doc.text(`${Number(s.hours)} approved hours`, m, y); doc.text(`Week total ${money(s.total)}`, pw - m, y, { align: "right" }); y += 14;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8);
  doc.text(`Overtime: ${otLine(s).toLowerCase()}. Hours are recorded and approved by Fairfield Response Group. Questions: use "Question about these hours" in the portal.`, m, y);
  return doc;
}
/** Builds and saves the file from the click that asked for it. */
export async function downloadAgencyStatement(s: WeekStatement, info: StatementPdfInfo) {
  (await buildAgencyStatementPdf(s, info)).save(statementFileName(info.number, s.week_start));
}
