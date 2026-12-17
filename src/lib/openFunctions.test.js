import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  DOCUMENT_CHECK_DEFAULTS, escapeHtml, invitationNoticeAllowed, isUuid, poEvent, statusLabel,
} from "../../supabase/functions/_shared/callerRules.ts";

const fn = (name) => readFileSync(`supabase/functions/${name}/index.ts`, "utf8");
const guardLine = (roles) => `const caller = await requireCaller(req, ${roles});`;
/** The caller check must come before the request body is read. */
const guardedBeforeBody = (src, roles) => {
  const at = src.indexOf(guardLine(roles));
  return at > 0 && src.includes("if (caller instanceof Response) return caller;") && at < src.indexOf("req.json()");
};

describe("functions that used to be open to anyone", () => {
  test("staff-only functions check the caller before reading the request", () => {
    expect(guardedBeforeBody(fn("extract-work-order-items"), "STAFF_ROLES")).toBe(true);
    expect(guardedBeforeBody(fn("analyze-dev-screenshot"), "STAFF_ROLES")).toBe(true);
    expect(guardedBeforeBody(fn("generate-wh347"), "MANAGER_ROLES")).toBe(true);
    expect(guardedBeforeBody(fn("notify-po-status-change"), "STAFF_ROLES")).toBe(true);
  });

  test("scheduled jobs accept only the schedule, another server function or an admin", () => {
    for (const name of ["remove-inactive-assignments", "check-expiring-invitations", "check-missed-clock-ins", "check-missing-time-entries"]) {
      const src = fn(name);
      const at = src.indexOf(guardLine("ADMIN_ROLES"));
      expect(at).toBeGreaterThan(0);
      // nothing is read from the database before the check
      expect(at).toBeLessThan(src.indexOf("createClient("));
    }
  });

  test("the payroll form export logs no field values, names or pay", () => {
    const logs = fn("generate-wh347").split("\n").filter((l) => /console\.(log|error|warn)/.test(l)).join("\n");
    expect(logs).not.toMatch(/value|emp\.|formData\.|allFieldNames|substring|= \"\$\{/);
  });
});

describe("work order status notice", () => {
  test("the status comes from the saved record and only a server caller can name the previous one", () => {
    expect(poEvent("sent", "anything", false)).toBe("po_sent");
    expect(poEvent("pending_approval", undefined, false)).toBe("po_submitted_for_approval");
    expect(poEvent("draft", "pending_approval", true)).toBe("po_approved");
    expect(poEvent("cancelled", "pending_approval", true)).toBe("po_rejected");
    // a signed-in person cannot claim an approval or a rejection
    expect(poEvent("draft", "pending_approval", false)).toBe("po_status_changed");
    expect(poEvent("cancelled", "pending_approval", false)).toBe("po_status_changed");
    expect(statusLabel("in-progress")).toBe("In Progress");
    const src = fn("notify-po-status-change");
    expect(src).toContain("const newStatus = String(po.status ?? '');");
    expect(src).not.toMatch(/\{ purchaseOrderId, newStatus/);
  });

  test("text placed in the email is escaped", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe("&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
    expect(escapeHtml(null)).toBe("");
    const html = fn("notify-po-status-change").split("const htmlBody")[1].split("resend.emails.send")[0];
    const raw = (html.match(/\$\{[^}]*\}/g) ?? []).filter((x) => !/^\$\{(esc\(|money\(|lineItemsHtml|po\.notes \? `|new Date\(po\.due_date\))/.test(x));
    expect(raw).toEqual([]);
  });
});

describe("invitation accepted notice", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const inv = (over) => ({ status: "accepted", used_at: "2026-12-17T11:30:00Z", invited_by: "u1", ...over });
  test("only an invitation accepted within the last hour is announced", () => {
    expect(invitationNoticeAllowed(inv({}), now)).toBe(true);
    expect(invitationNoticeAllowed(inv({ used_at: "2026-12-17T10:59:00Z" }), now)).toBe(false);
    expect(invitationNoticeAllowed(inv({ status: "pending", used_at: null }), now)).toBe(false);
    expect(invitationNoticeAllowed(inv({ status: "cancelled" }), now)).toBe(false);
    expect(invitationNoticeAllowed(inv({ invited_by: null }), now)).toBe(false);
    expect(invitationNoticeAllowed(null, now)).toBe(false);
    expect(isUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isUuid("x' or 1=1")).toBe(false);
  });
  test("email, name and role come from the saved invitation, once per invitation", () => {
    const src = fn("notify-invitation-accepted");
    expect(src).not.toMatch(/newUserEmail\s*[,}].*=\s*await req\.json|body\?\.(newUserEmail|newUserName|role)/);
    expect(src).toContain('const newUserEmail = String(invitation.email);');
    expect(src).toContain('const role = String(invitation.role);');
    expect(src).toContain('p_action: "invite_accepted_notice"');
    expect(src.indexOf("attempt_once")).toBeLessThan(src.indexOf("resend.emails.send"));
    expect(src).toMatch(/\$\{esc\(newUserName\)\}/);
  });
});

describe("document photo check stays open to workers but is counted", () => {
  const src = fn("verify-document");
  test("starting limits and the settings name", () => {
    expect(DOCUMENT_CHECK_DEFAULTS).toEqual({ per_network_per_hour: 100, per_day: 1000 });
    const sql = readFileSync("drizzle/migrations/0211_open_function_limits.sql", "utf8");
    expect(sql).toContain(`'{"per_network_per_hour": 100, "per_day": 1000}'`);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.document_check_allowed\(text\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.attempt_once\(text, text, integer\) FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/CREATE TABLE/i);
  });
  test("no sign-in and no new field are required; over a limit or a failed count answers unavailable", () => {
    expect(src).not.toContain("requireCaller(");
    expect(src).toContain("const { imageBase64, imageType, expectedDocumentType, expectedSSN } = await req.json();");
    expect(src).toContain("if (await staffExempt(req)) return true;");
    expect(src).toContain("return !error && data === true;");
    expect(src).toMatch(/catch \{\s*console\.error\('Document check limit failed'\);\s*return false;/);
    expect(src).toMatch(/if \(!\(await checkAllowed\(req\)\)\) \{[^}]*return unavailable\(\);/);
    expect(src.indexOf("checkAllowed(req))")).toBeLessThan(src.indexOf("const ask = () => fetch("));
  });
  test("nothing from the image or the answer is logged", () => {
    const logs = src.split("\n").filter((l) => /console\./.test(l)).join("\n");
    expect(logs).not.toMatch(/imageBase64|expectedSSN\b|extracted|errorText|aiResponse|content/);
  });
});

describe("onboarding link request", () => {
  test("one staff notice per email per hour, same neutral answer", () => {
    const src = fn("resend-onboarding-link");
    expect((src.match(/if \(await noticeOnce\(supabase, normalizedEmail\)\) await supabase\.from\("admin_notifications"\)\.insert/g) ?? []).length).toBe(2);
    expect(src).toContain('p_action: "resend_link_notice"');
    expect(src).toContain("p_minutes: 60");
    expect((src.match(/If an account exists with this email, a new onboarding link will be sent\./g) ?? []).length).toBe(5);
  });
});
