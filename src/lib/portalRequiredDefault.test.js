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
    // The completion rule's self-check runs on a throwaway table, never on workers.
    const real = (f) => read(`${dir}/${f}`).split("\n").filter((l) => !l.includes("_portal_rule_check")).join("\n");
    for (const f of migrations) expect(real(f)).not.toMatch(/portal_required\s*(=|:=|=>)\s*true/i);
  });
});

describe("finishing onboarding without an I-9 unchecks Requires Portal Access", () => {
  const file = migrations.filter((f) => read(`${dir}/${f}`).includes("portal_not_required_on_onboarding_completed()")).at(-1);
  const sql = file ? read(`${dir}/${file}`) : "";
  const body = sql.slice(sql.indexOf("AS $$"), sql.indexOf("$$;"));

  test("a trigger runs before every update of a worker, whatever path completes onboarding", () => {
    expect(sql).toMatch(/CREATE TRIGGER trg_portal_not_required_on_onboarding_completed\s+BEFORE UPDATE ON public\.personnel\s+FOR EACH ROW\s+EXECUTE FUNCTION public\.portal_not_required_on_onboarding_completed\(\)/);
  });

  test("it acts only on the change into completed, and only while the I-9 is not completed", () => {
    expect(body).toContain("NEW.onboarding_status = 'completed'");
    expect(body).toContain("OLD.onboarding_status IS DISTINCT FROM 'completed'");
    expect(body).toContain("NEW.i9_completed_at IS NULL");
    expect(body.match(/NEW\.portal_required\s*:=/g)).toHaveLength(1);
    expect(body).toMatch(/NEW\.portal_required\s*:=\s*false/);
  });

  test("the database check covers each case and stops the change if one fails", () => {
    for (const n of [1, 2, 3, 4, 5]) expect(sql).toContain(`portal rule check ${n} failed`);
    expect(sql).toContain("UPDATE _portal_rule_check SET portal_required = true WHERE id = 4"); // manager re-check stays
    expect(sql).not.toMatch(/update\s+(public\.)?personnel\s/i);
  });

  test("the function cannot be called directly", () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.portal_not_required_on_onboarding_completed\(\) FROM PUBLIC, anon, authenticated/);
  });
});
