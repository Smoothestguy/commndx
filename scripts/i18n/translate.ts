// Fills src/lib/i18n/es.json with Spanish for every string the worker-facing screens can show.
// Run: bun scripts/i18n/translate.ts   (only strings without Spanish are sent; existing entries are kept).
import { streamResponse } from "@lovable.dev/ai-gateway";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, extract } from "./files";

const OUT = join(ROOT, "src/lib/i18n/es.json");
const dict: { exact: Record<string, string>; patterns: Record<string, string> } = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { exact: {}, patterns: {} };
const { exact, patterns } = extract();
const todo = [...[...exact].filter((s) => !(s in dict.exact)).map((s) => ({ kind: "exact" as const, s })), ...[...patterns].filter((s) => !(s in dict.patterns)).map((s) => ({ kind: "patterns" as const, s }))];
console.log("to translate:", todo.length);

const schema = { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["i", "es"], properties: { i: { type: "integer" }, es: { type: "string" } } } } } } as const;
const INSTRUCTIONS = `You translate the interface text of a worker app (job applications, onboarding paperwork, time clock, pay, tax forms, legal notices) from English to natural Latin-American Spanish for field workers in the United States.
Rules:
- Return every numbered item under the same number "i". Translate each on its own.
- Say exactly what the English says; never add or drop meaning. Informal "tú". Plain, short words a phone user understands.
- Keep placeholders like {0}, {1} exactly. Keep numbers, units, dates, pay amounts, company names (Fairfield Response Group, FRG, Command X), product names, form names (W-9, 1099, I-9, ITIN, SSN, EIN, E-Verify), email addresses, URLs and phone numbers unchanged.
- Keep leading/trailing punctuation, asterisks (*), colons and ellipses in the same place. Spanish questions and exclamations open with ¿ and ¡.
- An item that is already bilingual ("English / Español") becomes the Spanish part only.
- Legal sentences stay formal and complete.
- An item that is a name, code, example value or not real text is returned unchanged.`;

async function batch(items: typeof todo) {
  const stream = await streamResponse({
    model: "openai/gpt-6.1-sol", instructions: INSTRUCTIONS,
    input: [{ role: "user", content: items.map((m, i) => `${i}. ${m.s}`).join("\n") }],
    text: { format: { type: "json_schema", name: "spanish_ui_text", schema, strict: true } },
  });
  let raw = "";
  for await (const e of stream) if (e.type === "response.output_text.delta") raw += e.delta;
  for (const it of (JSON.parse(raw).items ?? []) as { i: number; es: string }[]) {
    const m = items[it.i]; const es = String(it.es ?? "").trim();
    if (!m || !es) continue;
    if (m.kind === "patterns" && (m.s.match(/\{\d+\}/g) ?? []).some((p) => !es.includes(p))) continue;
    dict[m.kind][m.s] = es;
  }
}
const SIZE = 45, chunks: (typeof todo)[] = [];
for (let i = 0; i < todo.length; i += SIZE) chunks.push(todo.slice(i, i + SIZE));
let next = 0, failed = 0;
await Promise.all(Array.from({ length: 5 }, async () => {
  while (next < chunks.length) {
    const c = chunks[next++];
    try { await batch(c); } catch (e) { failed++; console.error("batch failed:", (e as Error).message?.slice(0, 120)); }
    const sorted = { exact: Object.fromEntries(Object.entries(dict.exact).sort()), patterns: Object.fromEntries(Object.entries(dict.patterns).sort()) };
    mkdirSync(join(ROOT, "src/lib/i18n"), { recursive: true });
    writeFileSync(OUT, JSON.stringify(sorted, null, 1) + "\n");
  }
}));
console.log("done; exact:", Object.keys(dict.exact).length, "patterns:", Object.keys(dict.patterns).length, "failed batches:", failed);
