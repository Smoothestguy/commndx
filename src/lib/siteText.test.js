import { describe, expect, test } from "bun:test";
import { SITE_TEXT_DEFAULT, contactLine, pocProblem, personShift, renderSiteText, reportLabel, rosterStatus, ROSTER_STATUS, shiftLine, siteTextSkipReason, siteTextTemplate, time12, tzShort, plainText, siteTemplateProblem } from "./siteText";

const zone = "America/New_York", at = Date.parse("2026-12-12T12:00:00Z"); // Sat Dec 12, 7:00 AM in Florida
const shifts = [{ key: "day", start: "07:00", end: "19:00" }, { key: "night", start: "19:00", end: "07:00" }];

describe("assignment text", () => {
  test("only people unassigned from the project or not on this site's roster are skipped", () => {
    expect(siteTextSkipReason({ onRoster: true, unassignedFromProject: false })).toBe(null); // before the start date is fine
    expect(siteTextSkipReason({ onRoster: false, unassignedFromProject: false })).toBe("not on this site's roster");
    expect(siteTextSkipReason({ onRoster: true, unassignedFromProject: true })).toBe("unassigned from project");
  });

  test("roster statuses: Pending onboarding / Assigned – before start / Active / Unassigned from project (available)", () => {
    const label = (o) => ROSTER_STATUS[rosterStatus({ today: "2026-12-11", startDate: "2026-12-12", ...o })];
    expect(label({ status: "pending" })).toBe("Pending onboarding");
    expect(label({ status: "active" })).toBe("Assigned – before start");
    expect(label({ status: "active", today: "2026-12-12" })).toBe("Active");
    expect(label({ status: "active", unassignedFromProject: true })).toBe("Unassigned from project (available)");
    expect(label({ status: "unassigned" })).toBe("Unassigned from project (available)");
  });

  test("times are 12-hour with a short zone and the weekday, never the long zone name", () => {
    expect(reportLabel(at, zone, "en")).toBe("Sat, Dec 12 at 7:00 AM ET");
    expect(reportLabel(at, zone, "es")).toBe("sab, 12 dic a las 7:00 AM ET");
    expect(tzShort("America/Chicago", Date.parse("2026-07-01T12:00:00Z"))).toBe("CT");
    expect(time12("19:00:00")).toBe("7:00 PM"); expect(time12("00:30")).toBe("12:30 AM"); expect(time12("12:00")).toBe("12:00 PM");
  });

  test("the shift line shows the person's shift, or asks them to choose when the site has two and none is set", () => {
    expect(shiftLine(personShift("night", shifts), zone, at, "en")).toBe("Night, 7:00 PM-7:00 AM ET");
    expect(shiftLine(personShift("day", shifts), zone, at, "es")).toBe("Dia, 7:00 AM-7:00 PM ET");
    expect(shiftLine(personShift(null, shifts), zone, at, "en")).toBe("Choose your shift when you confirm");
    expect(shiftLine(personShift(null, [shifts[0]]), zone, at, "en")).toBe("Day, 7:00 AM-7:00 PM ET");
  });

  test("the on-site contact needs a real phone; otherwise the line is left out", () => {
    expect(pocProblem("Jaime", "Garcia")).toBe("bad_phone");
    expect(pocProblem(null, null)).toBe("missing");
    expect(contactLine("Maria Lopez", "561-555-0100")).toBe("Maria Lopez, (561) 555-0100");
    const text = renderSiteText(SITE_TEXT_DEFAULT.en, { site: "5052 Palm Beach", shift: "Day, 7:00 AM-7:00 PM ET", report: "Sat, Dec 12 at 7:00 AM ET", directions: "{link}", contact: contactLine("Jaime", "Garcia"), confirm: "{confirm}" });
    expect(text).not.toContain("On-site contact");
    expect(text).toBe(["Fairfield Response Group - Assignment confirmed", "Site: 5052 Palm Beach", "Shift: Day, 7:00 AM-7:00 PM ET", "Report: Sat, Dec 12 at 7:00 AM ET",
      "Directions: {link}", "Please confirm: {confirm}", "Questions: (855) 501-5395. Reply STOP to opt out."].join("\n"));
  });

  test("no address, no punch link, and Spanish has no accented letters", () => {
    for (const lang of ["en", "es"]) {
      const t = renderSiteText(SITE_TEXT_DEFAULT[lang], { site: "Sitio Señal Águila – 5052", shift: "x", report: "y", directions: "{link}", contact: "Ana, (561) 555-0100", confirm: "{confirm}" });
      expect(t).not.toMatch(/punch|check out|tap again|address|direccion:/i);
      expect(t).not.toMatch(/[áéíóúÁÉÍÓÚ–]/);
      expect(t).toContain("Senal Aguila - 5052".replace("n", "ñ"));
    }
    expect(SITE_TEXT_DEFAULT.es).toContain("Responda STOP para no recibir mensajes.");
    expect(plainText("“Día” – mañana…")).toBe('"Dia" - mañana...');
  });

  test("the owner's saved wording wins; an empty one falls back to the built-in wording", () => {
    expect(siteTextTemplate({ content_en: "Hi {site}", content_es: "  " }, "en")).toBe("Hi {site}");
    expect(siteTextTemplate({ content_en: "Hi {site}", content_es: "  " }, "es")).toBe(SITE_TEXT_DEFAULT.es);
    expect(siteTextTemplate(null, "en")).toBe(SITE_TEXT_DEFAULT.en);
    expect(siteTemplateProblem("")).toBeTruthy(); expect(siteTemplateProblem("a {confirm} b {confirm}")).toBeTruthy(); expect(siteTemplateProblem(SITE_TEXT_DEFAULT.en)).toBe(null);
  });
});
