import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { SUBMITTING_WORDS, canRemoveStoredFile, runOnce, uniqueDocuments } from "./onboardingSubmit";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const migrations = new URL("../../drizzle/migrations/", import.meta.url);
const migration = readFileSync(new URL(readdirSync(migrations).find((f) => f.endsWith("_onboarding_single_submit.sql")), migrations), "utf8");

describe("one tap, one submit", () => {
  test("a second tap while the first submit is still saving does nothing", async () => {
    const busy = { current: false };
    const states = [];
    let runs = 0;
    let release;
    const work = () => { runs += 1; return new Promise((r) => { release = r; }); };
    const first = runOnce(busy, (b) => states.push(b), work);
    const second = runOnce(busy, (b) => states.push(b), work);
    const third = runOnce(busy, (b) => states.push(b), work);
    expect(runs).toBe(1);
    expect(busy.current).toBe(true);
    expect(await second).toBeUndefined();
    expect(await third).toBeUndefined();
    release("done");
    expect(await first).toBe("done");
    expect(busy.current).toBe(false);
    expect(states).toEqual([true, false]);
  });
  test("the button is released after an early return and after a failure, so the worker can try again", async () => {
    const busy = { current: false };
    const states = [];
    await runOnce(busy, (b) => states.push(b), async () => undefined);
    expect(busy.current).toBe(false);
    await expect(runOnce(busy, (b) => states.push(b), async () => { throw new Error("no"); })).rejects.toThrow("no");
    expect(busy.current).toBe(false);
    expect(states).toEqual([true, false, true, false]);
    let runs = 0;
    await runOnce(busy, () => {}, async () => { runs += 1; });
    expect(runs).toBe(1);
  });
  test("button wording", () => {
    expect(SUBMITTING_WORDS).toEqual({ en: "Submitting…", es: "Enviando…" });
  });
  test("the onboarding page guards the whole submit and disables the button", () => {
    const page = read("../pages/PersonnelOnboarding.tsx");
    expect(page).toContain("const handleSubmit = () => runOnce(submittingRef, setSubmitting, submitOnboarding);");
    expect(page).toContain("disabled={!canProceed() || submitting || completeOnboarding.isPending}");
    expect(page).toContain("SUBMITTING_WORDS[");
    for (const f of ["../pages/VendorOnboarding.tsx", "../pages/PersonnelRegistrationPortal.tsx"]) expect(read(f)).toContain("runOnce(submittingRef, setSubmitting,");
  });
});

describe("documents are saved once", () => {
  const a = { document_type: "ssn_card", path: "pending/s/ssn_card-1.jpg", name: "first" };
  test("the same file for the same document is sent once, first entry kept", () => {
    const out = uniqueDocuments([a, { ...a, name: "repeat" }, { document_type: "government_id", path: "pending/s/government_id-2.jpg" }]);
    expect(out.map((d) => d.name ?? d.document_type)).toEqual(["first", "government_id"]);
  });
  test("different files and different documents are all kept; nothing is fine", () => {
    expect(uniqueDocuments([a, { ...a, path: "pending/s/ssn_card-9.jpg" }, { ...a, document_type: "government_id" }])).toHaveLength(3);
    expect(uniqueDocuments(null)).toEqual([]);
  });
  test("the completion sends the de-duplicated list with the file size", () => {
    expect(read("../integrations/supabase/hooks/usePersonnelOnboarding.ts")).toContain("uniqueDocuments(formData.documents).map(");
    expect(read("../components/personnel/registration/CategoryDocumentUpload.tsx")).toContain("fileSize: file.size,");
  });
  test("the server locks the link and skips repeats and files the worker already has", () => {
    expect(migration).toMatch(/AND expires_at > now\(\)\s+FOR UPDATE;/);
    expect(migration).toContain("SELECT DISTINCT ON (t.doc->>'type', t.doc->>'path') t.doc");
    expect(migration).toContain("WHERE NOT EXISTS (SELECT 1 FROM personnel_documents pd WHERE pd.personnel_id = p_personnel_id AND pd.file_path = t.doc->>'path')");
    expect(migration).not.toMatch(/CREATE\s+UNIQUE\s+INDEX/i);
    expect(migration).not.toMatch(/^\s*(DELETE FROM|UPDATE) (public\.)?(personnel_documents|admin_notifications)\b(?!.*created_at = now\(\) - interval)/m);
    // unchanged parts of the completion
    for (const part of ["_link_device_ok(", "private.encrypt_sensitive(btrim(p_ssn_full))", "DELETE FROM emergency_contacts WHERE personnel_id = p_personnel_id;", "SET used_at = v_current_time"]) expect(migration).toContain(part);
  });
});

describe("deleting a document", () => {
  test("the stored file goes only when no other row uses it", () => {
    expect(canRemoveStoredFile(0, false)).toBe(true);
    expect(canRemoveStoredFile(1, false)).toBe(false);
    expect(canRemoveStoredFile(null, false)).toBe(false);
    expect(canRemoveStoredFile(0, true)).toBe(false);
  });
  test("the delete looks for other rows on the same file first", () => {
    const hook = read("../integrations/supabase/hooks/usePersonnelDocuments.ts");
    expect(hook).toContain('.eq("file_path", filePath)');
    expect(hook.indexOf("canRemoveStoredFile(count, !!lookupError)")).toBeLessThan(hook.indexOf(".remove([filePath])"));
  });
});

describe("one Onboarding Complete notification", () => {
  const fn = read("../../supabase/functions/create-admin-notification/index.ts");
  test("the sender writes it through the once-only helper with a 10-minute window", () => {
    expect(fn).toContain("const ONCE_MINUTES = 10;");
    expect(fn).toMatch(/notification_type === "onboarding_complete"[^\n]*\n\s*const \{ data: written, error: onceError \} = await supabase\.rpc\("admin_notify_once"/);
    expect(fn.indexOf('rpc("admin_notify_once"')).toBeLessThan(fn.lastIndexOf('.from("admin_notifications")\n      .insert(notifications)'));
  });
  test("the helper takes turns, checks the window, is server-only and was checked on a throwaway table", () => {
    expect(migration).toContain("pg_advisory_xact_lock(hashtextextended('admin_notify_once:' || p_type || ':' || p_related_id::text, 0))");
    expect(migration).toContain("n.related_id = p_related_id AND n.notification_type = p_type");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.admin_notify_once(text, uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;");
    expect(migration).toContain("CREATE TEMP TABLE admin_notifications (LIKE public.admin_notifications INCLUDING DEFAULTS) ON COMMIT DROP;");
    for (const n of [1, 2, 3, 4, 5, 6]) expect(migration).toContain(`notice check ${n}`);
  });
  test("it is sent only after the completion succeeded", () => {
    const hook = read("../integrations/supabase/hooks/usePersonnelOnboarding.ts");
    expect(hook.indexOf("if (!result.success)")).toBeGreaterThan(0);
    expect(hook.indexOf("if (!result.success)")).toBeLessThan(hook.indexOf('notification_type: "onboarding_complete"'));
  });
});
