import { describe, expect, test } from "bun:test";
import { cleanJobText, heroFacts, jobContent, payLabel, polishedFor, provideChips, shareDescription, splitJobText } from "./applyPage";
import { formatPhone, nextPhoneDigits, phoneDigits } from "./phoneFormat";

const RAW = "Needing Temporary Contract Labor for setting up traffic barriers for 3 days must be able to lift 50 lbs work outside and in unfavorable weather conditions. this gig is a fast paced gig requiring working motivated personnel .";
const TO = { title: "West Palm Beach Traffic Barriers", work_summary: RAW, location_address: "West Palm Beach Florida", start_at: "2026-12-13T17:00:00Z", approx_duration: "3 days", days_per_week: 7, hours_per_day: 12, lodging_status: "not_provided", mob_demob_paid: false };

describe("apply page facts", () => {
  test("no positions: the openings fact is hidden instead of showing 1", () => {
    const keys = heroFacts(TO, [], "en").map((f) => f.key);
    expect(keys).toEqual(["start", "location", "duration", "schedule"]);
    expect(heroFacts(TO, [], "en").find((f) => f.key === "schedule").label).toBe("7 days/wk · 12 hrs/day");
  });
  test("openings are the sum of position headcounts", () => {
    const facts = heroFacts(TO, [{ position_label: "General Labor", headcount: 50, advertised_pay_rate: null }, { position_label: "Forklift Operator", headcount: 3, advertised_pay_rate: 20 }], "en");
    expect(facts.at(-1)).toEqual({ key: "openings", label: "53 openings" });
    expect(heroFacts(TO, [{ position_label: "x", headcount: 1, advertised_pay_rate: null }], "es").at(-1).label).toBe("1 vacante");
  });
  test("pay shows only when a public rate exists", () => {
    expect(payLabel({ position_label: "a", headcount: 1, advertised_pay_rate: 20 }, "en")).toBe("$20/hr");
    expect(payLabel({ position_label: "a", headcount: 1, advertised_pay_rate: 18.5 }, "en")).toBe("$18.50/hr");
    expect(payLabel({ position_label: "a", headcount: 1, advertised_pay_rate: null }, "en")).toBe("Pay discussed at hire");
  });
  test("what we provide lists positives only, plus weekly pay", () => {
    expect(provideChips(TO, "en")).toEqual(["Weekly pay"]);
    expect(provideChips({ per_diem_amount: 50, lodging_status: "provided", meals_provided: true, mob_demob_paid: true }, "en"))
      .toEqual(["Per diem $50/day", "Lodging provided", "Meals provided", "Travel to and from site paid", "Weekly pay"]);
  });
  test("link preview uses the same facts", () => {
    const d = shareDescription(TO, [{ position_label: "a", headcount: 3, advertised_pay_rate: 20 }]);
    expect(d.startsWith("$20/hr · Starts Dec 13 · West Palm Beach Florida · 3 days · 7 days/wk · 12 hrs/day · 3 openings")).toBe(true);
  });
});

describe("staff description", () => {
  test("cleanup fixes spacing and capitals without changing words", () => {
    expect(cleanJobText("long  hours .  this gig is fast .")).toBe("Long hours. This gig is fast.");
  });
  test("bullets and requirements come only from the staff's text", () => {
    const { bullets, requirements } = splitJobText(RAW);
    expect(bullets).toEqual(["Needing Temporary Contract Labor for setting up traffic barriers for 3 days", "This gig is a fast paced gig requiring working motivated personnel"]);
    expect(requirements).toEqual(["Must be able to lift 50 lbs work outside and in unfavorable weather conditions"]);
    const words = (s) => s.toLowerCase().match(/[a-z0-9]+/g);
    for (const w of words([...bullets, ...requirements].join(" "))) expect(words(RAW)).toContain(w);
  });
  test("polished text is used only while it matches the saved description", () => {
    const polished = { source: RAW, en: { bullets: ["Set up traffic barriers"], requirements: ["Lift 50 lbs"] }, es: { bullets: ["Instalar barreras de tráfico"], requirements: ["Levantar 50 lb"] } };
    expect(jobContent({ ...TO, work_summary_polished: polished }, "es").bullets).toEqual(["Instalar barreras de tráfico"]);
    expect(polishedFor({ ...TO, work_summary: RAW + " edited", work_summary_polished: polished }, "en")).toBeNull();
    expect(jobContent({ ...TO, work_summary: RAW + " edited", work_summary_polished: polished }, "en").bullets.length).toBeGreaterThan(1);
  });
});

describe("single phone field", () => {
  test("formats as it is typed", () => {
    expect(formatPhone("5")).toBe("(5");
    expect(formatPhone("5551")).toBe("(555) 1");
    expect(formatPhone("5551234567")).toBe("(555) 123-4567");
    expect(phoneDigits("+1 (555) 123-4567")).toBe("5551234567");
  });
  test("backspace over a formatting character removes the digit before it", () => {
    expect(nextPhoneDigits("5551234", "(555) 1234")).toBe("555123"); // the "-" was deleted: digits unchanged, so drop one
    expect(nextPhoneDigits("5551", "(555) ")).toBe("555"); // normal backspace
    expect(nextPhoneDigits("555", "(5559")).toBe("5559"); // typing continues
  });
});
