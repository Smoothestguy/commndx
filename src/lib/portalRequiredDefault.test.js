import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");
const dir = "drizzle/migrations";
const migrations = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

describe("new workers start with Requires Portal Access unchecked", () => {
  test("the column default is false, and no later migration turns it back on", () => {
    const setters = migrations.filter((f) => /portal_required\s+set\s+default/i.test(read(`${dir}/${f}`)));
    expect(setters.length).toBeGreaterThan(0);
    expect(read(`${dir}/${setters.at(-1)}`)).toMatch(/portal_required\s+SET\s+DEFAULT\s+false/i);
  });

  test("the default change does not rewrite existing records", () => {
    for (const f of migrations) expect(read(`${dir}/${f}`)).not.toMatch(/update\s+(public\.)?personnel\s+set[^;]*portal_required/i);
  });

  test("applicant hire sets it to false", () => {
    const s = read("src/integrations/supabase/hooks/useStaffingApplications.ts");
    const payload = s.slice(s.indexOf("applicant_id: applicant.id,\n    vendor_id"), s.indexOf('from("personnel").insert(payload'));
    expect(payload).toContain("portal_required: false");
  });

  test("registration approval sets it to false", () => {
    const s = read("supabase/functions/approve-personnel-registration/index.ts");
    const start = s.indexOf("const insertPayload = {");
    expect(s.slice(start, start + 120)).toContain("portal_required: false");
  });

  test("file import sets it to false unless the file gives a value", () => {
    expect(read("src/components/personnel/PersonnelImportDialog.tsx")).toContain("{ portal_required: false, ...fields }");
  });

  test("Add Personnel and Quick add keep false; the edit form shows empty values unchecked", () => {
    const form = read("src/components/personnel/PersonnelForm.tsx");
    expect(form).toContain("portal_required: (personnel as any)?.portal_required ?? false");
    expect(form).toContain("portal_required: data.portal_required ?? false");
    expect(read("src/components/project-hub/QuickAddPerson.tsx")).toMatch(/portal_required:\s*false/);
  });

  test("no database function creates a worker with it switched on", () => {
    for (const f of migrations) expect(read(`${dir}/${f}`)).not.toMatch(/portal_required\s*(=|:=|=>)\s*true/i);
  });
});
