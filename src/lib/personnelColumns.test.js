import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { PERSONNEL_SAFE_COLUMNS, REGISTRATION_SAFE_COLUMNS, SENSITIVE_PERSONNEL_COLUMNS } from "./personnelColumns";

const ROOT = path.resolve(__dirname, "../..");
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "node_modules") return [];
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(e.name) && e.name !== "types.ts" && !/\.test\./.test(e.name) ? [p] : [];
  });

/** Wildcard reads of personnel / personnel_registrations: select("*"), "*, x", a bare select() after a write, or an embedded personnel(*). */
export function findWildcardPersonnelSelects(source) {
  const hits = [];
  const from = /\.from\(\s*["'`](personnel|personnel_registrations)["'`]\s*\)/g;
  let m;
  while ((m = from.exec(source))) {
    let seg = source.slice(from.lastIndex, from.lastIndex + 2500);
    const end = seg.search(/;\s*\n/);
    if (end >= 0) seg = seg.slice(0, end);
    const sel = /\.select\(\s*(\)|["'`]([^"'`]*)["'`])/g;
    let s;
    while ((s = sel.exec(seg))) {
      if (s[1] === ")" || /(^|,)\s*\*\s*(,|$)/.test(s[2] ?? "")) hits.push(source.slice(0, from.lastIndex + s.index).split("\n").length);
    }
  }
  const embed = /(?<![\w.])(?:\w+\s*:\s*)?(personnel|personnel_registrations)(\s*!\w+)?\s*(:\s*\w+\s*)?\(\s*\*/g;
  while ((m = embed.exec(source))) hits.push(source.slice(0, m.index).split("\n").length);
  return hits;
}

describe("personnel column lists", () => {
  it("never include SSN, ITIN or bank numbers, readable or encrypted", () => {
    for (const list of [PERSONNEL_SAFE_COLUMNS, REGISTRATION_SAFE_COLUMNS]) {
      const cols = list.split(",");
      for (const banned of SENSITIVE_PERSONNEL_COLUMNS) expect(cols).not.toContain(banned);
    }
    expect([...SENSITIVE_PERSONNEL_COLUMNS].sort()).toEqual(
      ["bank_account_number", "bank_account_number_encrypted", "bank_routing_number", "bank_routing_number_encrypted", "itin", "itin_encrypted", "ssn_encrypted", "ssn_full"],
    );
  });

  it("server copy matches the app copy", () => {
    const strip = (s) => s.replace(/^\/\/.*$/gm, "").replace(/\s+/g, " ").trim();
    expect(strip(fs.readFileSync(path.join(ROOT, "supabase/functions/_shared/personnelColumns.ts"), "utf8")))
      .toEqual(strip(fs.readFileSync(path.join(ROOT, "src/lib/personnelColumns.ts"), "utf8")));
  });

  it("detects wildcard reads", () => {
    expect(findWildcardPersonnelSelects('supabase.from("personnel").select("*").eq("id", id);\n')).toHaveLength(1);
    expect(findWildcardPersonnelSelects('supabase.from("personnel").update(x).eq("id", id).select().single();\n')).toHaveLength(1);
    expect(findWildcardPersonnelSelects('supabase.from("time_entries").select("id, personnel(*)");\n')).toHaveLength(1);
    expect(findWildcardPersonnelSelects('supabase.from("personnel").select("id, first_name").eq("id", id);\n')).toHaveLength(0);
    expect(findWildcardPersonnelSelects('supabase.from("personnel_certifications").select("*");\n')).toHaveLength(0);
  });

  it("no code reads whole personnel or registration records", () => {
    const offenders = [];
    for (const dir of ["src", "supabase/functions"]) {
      for (const file of walk(path.join(ROOT, dir))) {
        for (const line of findWildcardPersonnelSelects(fs.readFileSync(file, "utf8"))) offenders.push(`${path.relative(ROOT, file)}:${line}`);
      }
    }
    expect(offenders, "Name the columns (PERSONNEL_SAFE_COLUMNS / REGISTRATION_SAFE_COLUMNS) instead of select(*)").toEqual([]);
  });
});
