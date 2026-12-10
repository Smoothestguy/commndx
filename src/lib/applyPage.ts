// Everything the public apply page shows about a job is derived here from what staff typed.
// Nothing is invented: requirements are only the staff's own "must…/required…" phrases.

export type ApplyLang = "en" | "es";
export interface PolishedBlock { bullets: string[]; requirements: string[] }
export interface PolishedDescription { source: string; en: PolishedBlock; es: PolishedBlock }

export interface ApplyTaskOrder {
  title?: string | null;
  work_summary?: string | null;
  work_summary_polished?: unknown;
  location_address?: string | null;
  start_at?: string | null;
  approx_duration?: string | null;
  days_per_week?: number | null;
  hours_per_day?: number | null;
  per_diem_amount?: number | null;
  lodging_status?: string | null;
  meals_provided?: boolean | null;
  mob_demob_paid?: boolean | null;
}
export interface ApplyPosition { id?: string; position_label: string; headcount: number; advertised_pay_rate: number | null }

export const APPLY_TEXT = {
  en: {
    hiringNow: "Hiring now", starts: "Starts", openings: (n: number) => `${n} opening${n === 1 ? "" : "s"}`,
    perWeek: "days/wk", perDay: "hrs/day", positions: "Positions", theJob: "The job", provide: "What we provide",
    requirements: "Requirements", payAtHire: "Pay discussed at hire", perHour: "/hr",
    perDiem: (a: string) => `Per diem ${a}/day`, lodging: "Lodging provided", lodgingStipend: "Lodging stipend",
    meals: "Meals provided", mob: "Travel to and from site paid", weekly: "Weekly pay",
    trust: "Takes about 2 minutes · We'll text you · Reply STOP anytime", questions: "Questions? Call", privacy: "Privacy",
    cont: "Continue", startNew: "Start a new application",
  },
  es: {
    hiringNow: "Contratando ahora", starts: "Empieza", openings: (n: number) => `${n} vacante${n === 1 ? "" : "s"}`,
    perWeek: "días/sem", perDay: "h/día", positions: "Puestos", theJob: "El trabajo", provide: "Lo que ofrecemos",
    requirements: "Requisitos", payAtHire: "El pago se habla al contratar", perHour: "/h",
    perDiem: (a: string) => `Viáticos ${a}/día`, lodging: "Alojamiento incluido", lodgingStipend: "Ayuda para alojamiento",
    meals: "Comidas incluidas", mob: "Viaje de ida y vuelta pagado", weekly: "Pago semanal",
    trust: "Toma unos 2 minutos · Te enviamos un texto · Responde STOP cuando quieras", questions: "¿Preguntas? Llama al", privacy: "Privacidad",
    cont: "Continuar", startNew: "Empezar una solicitud nueva",
  },
} as const;

export const COMPANY_PHONE = "281-748-3832";

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
const cap = (s: string) => s.replace(/^[^\p{L}\p{N}]*\p{L}/u, (m) => m.toUpperCase());

/** Basic cleanup only: spacing, stray spaces before punctuation, sentence capitals. Words are never changed. */
export function cleanJobText(raw: string | null | undefined): string {
  const s = String(raw ?? "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\s+([.,;:!?])/g, "$1").trim();
  return s.split("\n").map((line) => line.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_m, a: string, b: string) => a + b.toUpperCase())).join("\n");
}

const REQUIREMENT = /\b(must|required|requirements?:)\b/i;

/** Raw staff text → short bullets, with the staff's own "must…/required…" phrases listed as requirements. */
export function splitJobText(raw: string | null | undefined): PolishedBlock {
  const bullets: string[] = [], requirements: string[] = [];
  const tidy = (s: string) => cap(s.replace(/^[\s•\-–*·]+/, "").replace(/[\s.;,]+$/, "").replace(/\s+(and|y)$/i, "").trim());
  for (const sentence of cleanJobText(raw).split(/\n+|(?<=[.!?])\s+|\s*;\s*|\s+•\s+/)) {
    if (!sentence.trim()) continue;
    const at = sentence.search(REQUIREMENT);
    if (at < 0) { const b = tidy(sentence); if (b) bullets.push(b); continue; }
    const before = tidy(sentence.slice(0, at)), req = tidy(sentence.slice(at).replace(/^requirements?:\s*/i, ""));
    if (before) bullets.push(before);
    if (req) requirements.push(req);
  }
  return { bullets, requirements };
}

/** The staff-accepted polished text, only while it still matches the saved description. */
export function polishedFor(to: ApplyTaskOrder, lang: ApplyLang): PolishedBlock | null {
  const p = to.work_summary_polished as Partial<PolishedDescription> | null | undefined;
  const block = p && typeof p === "object" ? p[lang] : null;
  if (!block || !Array.isArray(block.bullets) || !block.bullets.length) return null;
  if (String(p!.source ?? "").trim() !== String(to.work_summary ?? "").trim()) return null;
  return { bullets: block.bullets.map(String), requirements: Array.isArray(block.requirements) ? block.requirements.map(String) : [] };
}

export function jobContent(to: ApplyTaskOrder, lang: ApplyLang): PolishedBlock {
  return polishedFor(to, lang) ?? splitJobText(to.work_summary);
}

/** City, ST from a free-typed address; the address itself when it has no commas. */
export function shortLocation(address: string | null | undefined): string {
  const addr = String(address ?? "").trim();
  const parts = addr.split(",").map((s) => s.trim()).filter(Boolean);
  return parts.length >= 2 ? `${parts[parts.length - 2]}, ${parts[parts.length - 1].split(" ")[0]}` : addr;
}

export const openingsTotal = (positions: ApplyPosition[]) => positions.reduce((n, p) => n + (Number(p.headcount) || 0), 0);

export function payLabel(p: ApplyPosition, lang: ApplyLang): string {
  return p.advertised_pay_rate == null ? APPLY_TEXT[lang].payAtHire : `${money(Number(p.advertised_pay_rate))}${APPLY_TEXT[lang].perHour}`;
}

export function scheduleLabel(to: ApplyTaskOrder, lang: ApplyLang): string {
  const t = APPLY_TEXT[lang];
  return [to.days_per_week ? `${to.days_per_week} ${t.perWeek}` : "", to.hours_per_day ? `${Number(to.hours_per_day)} ${t.perDay}` : ""].filter(Boolean).join(" · ");
}

export function startLabel(to: ApplyTaskOrder, lang: ApplyLang): string {
  if (!to.start_at) return "";
  const d = new Date(to.start_at);
  if (isNaN(d.getTime())) return "";
  return `${APPLY_TEXT[lang].starts} ${d.toLocaleDateString(lang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric" })}`;
}

/** One line of key facts; each appears once. Openings are hidden (not "1") when no positions are listed. */
export function heroFacts(to: ApplyTaskOrder, positions: ApplyPosition[], lang: ApplyLang) {
  const total = openingsTotal(positions);
  return [
    { key: "start", label: startLabel(to, lang) },
    { key: "location", label: shortLocation(to.location_address) },
    { key: "duration", label: String(to.approx_duration ?? "").trim() },
    { key: "schedule", label: scheduleLabel(to, lang) },
    { key: "openings", label: total > 0 ? APPLY_TEXT[lang].openings(total) : "" },
  ].filter((f) => f.label);
}

/** Positive facts only; "not provided" never renders. Weekly pay is company policy on every job. */
export function provideChips(to: ApplyTaskOrder, lang: ApplyLang): string[] {
  const t = APPLY_TEXT[lang], out: string[] = [];
  if (to.per_diem_amount != null && Number(to.per_diem_amount) > 0) out.push(t.perDiem(money(Number(to.per_diem_amount))));
  if (to.lodging_status === "provided") out.push(t.lodging);
  if (to.lodging_status === "stipend") out.push(t.lodgingStipend);
  if (to.meals_provided) out.push(t.meals);
  if (to.mob_demob_paid) out.push(t.mob);
  out.push(t.weekly);
  return out;
}

/** Same facts as the hero, for link previews and the page description. */
export function shareDescription(to: ApplyTaskOrder, positions: ApplyPosition[]): string {
  const rates = positions.map((p) => p.advertised_pay_rate).filter((r): r is number => r != null).map(Number);
  const pay = rates.length ? (Math.min(...rates) === Math.max(...rates) ? `${money(rates[0])}/hr` : `${money(Math.min(...rates))}–${money(Math.max(...rates))}/hr`) : "";
  return [pay, ...heroFacts(to, positions, "en").map((f) => f.label), "Apply in 2 minutes"].filter(Boolean).join(" · ");
}
