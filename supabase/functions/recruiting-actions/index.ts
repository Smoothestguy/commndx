// Staff-triggered recruiting actions. Nothing here runs on its own:
//  - text_applicant: one text to one applicant about their application.
//  - cleanup_preview / cleanup_execute: close out a CLOSED posting's pending applications older
//    than 14 days, optionally texting the ones who consented and have not opted out.
//  - consent_preview / consent_send: one fixed opt-in text ("Reply YES…") to workers with no text consent.
//  - availability_preview / availability_send: "are you available?" check-in to applicants with a phone,
//    text consent, no opt-out, not do-not-rehire and not asked in the last 14 days.
// Every send is logged to applicant_messages; the database fills applications.contacted_at from that log.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { CONSENT_REQUEST_TEXT } from "../_shared/consentReply.ts";
import { NOT_RECRUITABLE, recruitingGate } from "../_shared/recruitingGate.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("text_applicant"), application_id: z.string().uuid(), message: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.literal("availability_preview"), applicant_ids: z.array(z.string().uuid()).max(5000).nullable().optional() }),
  z.object({ action: z.literal("availability_send"), applicant_ids: z.array(z.string().uuid()).min(1).max(50), message: z.string().trim().min(1).max(600) }),
  z.object({ action: z.literal("consent_preview"), personnel_ids: z.array(z.string().uuid()).max(2000).nullable().optional() }),
  z.object({ action: z.literal("consent_send"), personnel_ids: z.array(z.string().uuid()).min(1).max(50) }),
  z.object({ action: z.literal("cleanup_preview"), posting_id: z.string().uuid() }),
  z.object({
    action: z.literal("cleanup_execute"),
    posting_id: z.string().uuid(),
    text_them: z.boolean(),
    message: z.string().trim().max(1000).optional(),
    expected_count: z.number().int().min(0),
  }),
]);

export const toE164 = (raw: string | null | undefined): string | null => {
  const d = String(raw ?? "").replace(/\D/g, "");
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  return null;
};

export const fillTags = (template: string, tags: Record<string, string>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => tags[k] ?? "");

async function sendSms(to: string, text: string): Promise<{ ok: boolean; sid: string | null; error: string | null; code?: number }> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_PHONE_NUMBER");
  if (!sid || !token || !from) return { ok: false, sid: null, error: "Texting is not configured" };
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: to, From: from, Body: text }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, sid: null, error: data?.message ?? `HTTP ${res.status}`, code: data?.code };
    return { ok: true, sid: data?.sid ?? null, error: null };
  } catch (e) {
    return { ok: false, sid: null, error: String(e) };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);
    const { data: { user }, error: authErr } = await service.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);
    const { data: roles } = await service.from("user_roles").select("role").eq("user_id", user.id);
    if (!roles?.some((r: { role: string }) => ["admin", "manager"].includes(r.role))) return json({ error: "Forbidden" }, 403);

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    // Text-consent request to workers: ONE fixed opt-in text, only on a staff click. Eligibility (has a
    // mobile number, no consent yet, not opted out, not asked in the last 14 days) is decided by the database.
    if (body.action === "consent_preview" || body.action === "consent_send") {
      type Row = { personnel_id: string; first_name: string | null; full_name: string | null; phone: string | null; eligible: boolean; reason: string | null };
      const { data: rows, error: recErr } = await service.rpc("personnel_consent_request_recipients", { p_ids: body.personnel_ids ?? null });
      if (recErr) throw recErr;
      const list = (rows ?? []) as Row[];
      if (body.action === "consent_preview") {
        const skipped: Record<string, number> = {};
        for (const r of list) if (!r.eligible) skipped[r.reason ?? "not eligible"] = (skipped[r.reason ?? "not eligible"] ?? 0) + 1;
        return json({ message: CONSENT_REQUEST_TEXT, total: list.length, eligible_ids: list.filter((r) => r.eligible).map((r) => r.personnel_id), skipped });
      }
      let sent = 0, failed = 0, skippedCount = 0;
      const errors: string[] = [];
      for (const r of list) {
        const to = r.eligible ? toE164(r.phone) : null;
        if (!to) { skippedCount++; continue; }
        // Stamp first so a retry can never text the same person twice.
        const { data: stamped, error: stampErr } = await service.from("personnel")
          .update({ sms_consent_requested_at: new Date().toISOString() })
          .eq("id", r.personnel_id).is("sms_consent_at", null).select("id");
        if (stampErr || !stamped?.length) { skippedCount++; continue; }
        const res = await sendSms(to, CONSENT_REQUEST_TEXT);
        if (res.ok) sent++; else { failed++; if (res.error) errors.push(res.error); }
        if (res.code === 21610) await service.from("personnel").update({ sms_opted_out: true }).eq("id", r.personnel_id);
        const { error: logErr } = await service.from("messages").insert({
          recipient_type: "personnel", recipient_id: r.personnel_id, recipient_name: r.full_name || "Worker", recipient_phone: to,
          content: CONSENT_REQUEST_TEXT, status: res.ok ? "sent" : "failed", external_id: res.sid, error_message: res.error,
          sent_by: user.id, sent_at: res.ok ? new Date().toISOString() : null,
        });
        if (logErr) console.error("[recruiting-actions] consent log failed", logErr.message);
        await new Promise((done) => setTimeout(done, 150));
      }
      await service.from("audit_logs").insert({
        user_id: user.id, user_email: user.email ?? "", action_type: "sms_consent_requested", resource_type: "personnel",
        success: true, metadata: { requested: body.personnel_ids.length, sent, failed, skipped: skippedCount },
      });
      return json({ sent, failed, skipped: skippedCount, error: errors[0] ?? null });
    }

    if (body.action === "text_applicant") {
      const { data: app } = await service
        .from("applications")
        .select("id, job_posting_id, applicants!inner(id, first_name, phone, sms_opted_out)")
        .eq("id", body.application_id)
        .maybeSingle();
      // deno-lint-ignore no-explicit-any
      const ap: any = app ? (Array.isArray(app.applicants) ? app.applicants[0] : app.applicants) : null;
      if (!app || !ap) return json({ error: "Application not found" }, 404);
      if ((await recruitingGate(service, { applicantIds: [ap.id], phones: [ap.phone] })).blocks({ applicantId: ap.id, phone: ap.phone })) return json({ error: `Not sent: ${NOT_RECRUITABLE}` }, 409);
      if (ap.sms_opted_out) return json({ error: "This applicant opted out of texts" }, 409);
      const to = toE164(ap.phone);
      if (!to) return json({ error: "This applicant has no valid phone number" }, 400);
      const text = fillTags(body.message, { first_name: ap.first_name ?? "" });
      const r = await sendSms(to, text);
      if (r.code === 21610) await service.from("applicants").update({ sms_opted_out: true }).eq("id", ap.id);
      const { error: logErr } = await service.from("applicant_messages").insert({
        applicant_id: ap.id, job_posting_id: app.job_posting_id, channel: "sms", body: text,
        status: r.ok ? "sent" : "failed", error: r.error, twilio_sid: r.sid, created_by: user.id,
      });
      if (logErr) console.error("[recruiting-actions] log failed", logErr.message);
      return r.ok ? json({ sent: true }) : json({ sent: false, error: r.error }, 502);
    }

    // ---- availability check-in: who can get the text (no send) ----
    if (body.action === "availability_preview") {
      const ids = body.applicant_ids?.length ? body.applicant_ids : null;
      // Paged: the API returns at most 1,000 rows per call and the pool is larger than that.
      // deno-lint-ignore no-explicit-any
      const rows: any[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await service.rpc("availability_checkin_recipients", { p_applicant_ids: ids })
          .order("applicant_id").range(offset, offset + 999);
        if (error) return json({ error: error.message }, 500);
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const skipped: Record<string, number> = {};
      const eligible: string[] = [];
      const previewGate = await recruitingGate(service, { applicantIds: rows.filter((r) => r.eligible).map((r) => r.applicant_id), phones: rows.filter((r) => r.eligible).map((r) => r.phone) });
      // deno-lint-ignore no-explicit-any
      for (const r of rows) {
        if (r.eligible && previewGate.blocks({ applicantId: r.applicant_id, phone: r.phone })) skipped[NOT_RECRUITABLE] = (skipped[NOT_RECRUITABLE] ?? 0) + 1;
        else if (r.eligible) eligible.push(r.applicant_id);
        else skipped[r.reason ?? "not eligible"] = (skipped[r.reason ?? "not eligible"] ?? 0) + 1;
      }
      return json({ eligible: eligible.length, eligible_ids: eligible, skipped });
    }

    // ---- availability check-in: send one staff-confirmed batch; eligibility is re-checked here ----
    if (body.action === "availability_send") {
      const { data: rows, error } = await service.rpc("availability_checkin_recipients", { p_applicant_ids: body.applicant_ids });
      if (error) return json({ error: error.message }, 500);
      let sent = 0, failed = 0, skipped = body.applicant_ids.length - (rows ?? []).length;
      // deno-lint-ignore no-explicit-any
      const sendGate = await recruitingGate(service, { applicantIds: ((rows ?? []) as any[]).map((r) => r.applicant_id), phones: ((rows ?? []) as any[]).map((r) => r.phone) });
      // deno-lint-ignore no-explicit-any
      for (const row of (rows ?? []) as any[]) {
        const phone = toE164(row.phone);
        if (!row.eligible || !phone || sendGate.blocks({ applicantId: row.applicant_id, phone: row.phone })) { skipped++; continue; }
        const text = fillTags(body.message, { first_name: row.first_name ?? "" });
        const r = await sendSms(phone, text);
        if (r.ok) {
          sent++;
          const { error: askErr } = await service.from("applicants").update({ availability_asked_at: new Date().toISOString() }).eq("id", row.applicant_id);
          if (askErr) console.error("[recruiting-actions] availability stamp failed", askErr.message);
        } else failed++;
        if (r.code === 21610) await service.from("applicants").update({ sms_opted_out: true }).eq("id", row.applicant_id);
        const { error: logErr } = await service.from("applicant_messages").insert({
          applicant_id: row.applicant_id, channel: "sms", body: text,
          status: r.ok ? "sent" : "failed", error: r.error, twilio_sid: r.sid, created_by: user.id,
        });
        if (logErr) console.error("[recruiting-actions] log failed", logErr.message);
        await new Promise((res) => setTimeout(res, 150));
      }
      await service.from("audit_logs").insert({
        user_id: user.id, user_email: user.email ?? "", action_type: "availability_checkin_sent", resource_type: "applicant",
        success: true, metadata: { requested: body.applicant_ids.length, sent, failed, skipped },
      });
      return json({ sent, failed, skipped });
    }

    // ---- stale cleanup ----
    const { data: posting } = await service
      .from("job_postings")
      .select("id, is_open, project_task_orders ( title, projects:project_id ( name ) )")
      .eq("id", body.posting_id)
      .maybeSingle();
    if (!posting) return json({ error: "Posting not found" }, 404);
    if (posting.is_open) return json({ error: "Close the posting before cleaning up its applicants" }, 409);
    // deno-lint-ignore no-explicit-any
    const to: any = Array.isArray(posting.project_task_orders) ? posting.project_task_orders[0] : posting.project_task_orders;
    const projectName: string = (Array.isArray(to?.projects) ? to.projects[0]?.name : to?.projects?.name) ?? to?.title ?? "this job";
    const cutoff = new Date(Date.now() - 14 * 86400000).toISOString();

    if (body.action === "cleanup_preview") {
      const { data: rows, error } = await service
        .from("applications")
        .select("id, sms_consent, submitted_at, created_at, applicants!inner(phone, sms_opted_out, sms_consent_at)")
        .eq("job_posting_id", body.posting_id)
        .in("status", ["submitted", "updated", "needs_info", "reviewing"]);
      if (error) return json({ error: error.message }, 500);
      // deno-lint-ignore no-explicit-any
      const stale = (rows ?? []).filter((r: any) => (r.submitted_at ?? r.created_at) < cutoff);
      // deno-lint-ignore no-explicit-any
      const textable = stale.filter((r: any) => {
        const ap = Array.isArray(r.applicants) ? r.applicants[0] : r.applicants;
        return !!toE164(ap?.phone) && !ap?.sms_opted_out && (r.sms_consent === true || !!ap?.sms_consent_at);
      });
      return json({ count: stale.length, textable: textable.length, project_name: projectName, position: to?.title ?? "" });
    }

    // cleanup_execute
    if (body.text_them && !body.message) return json({ error: "A message is required to text applicants" }, 400);
    const { data: closed, error: closeErr } = await service.rpc("close_out_stale_applications", { p_posting_id: body.posting_id, p_by: user.id });
    if (closeErr) return json({ error: closeErr.message }, 500);
    let sent = 0, failed = 0, skipped = 0;
    const seen = new Set<string>();
    // deno-lint-ignore no-explicit-any
    const closeGate = body.text_them ? await recruitingGate(service, { applicantIds: ((closed ?? []) as any[]).map((r) => r.applicant_id), phones: ((closed ?? []) as any[]).map((r) => r.phone) }) : null;
    // deno-lint-ignore no-explicit-any
    for (const row of (closed ?? []) as any[]) {
      const phone = toE164(row.phone);
      if (!body.text_them || !row.can_text || !phone || seen.has(phone) || closeGate?.blocks({ applicantId: row.applicant_id, phone: row.phone })) { skipped++; continue; }
      seen.add(phone);
      const text = fillTags(body.message!, { project_name: projectName, first_name: row.first_name ?? "", position: to?.title ?? "" });
      const r = await sendSms(phone, text);
      if (r.ok) sent++; else failed++;
      if (r.code === 21610) await service.from("applicants").update({ sms_opted_out: true }).eq("id", row.applicant_id);
      const { error: logErr } = await service.from("applicant_messages").insert({
        applicant_id: row.applicant_id, job_posting_id: body.posting_id, channel: "sms", body: text,
        status: r.ok ? "sent" : "failed", error: r.error, twilio_sid: r.sid, created_by: user.id,
      });
      if (logErr) console.error("[recruiting-actions] log failed", logErr.message);
      await new Promise((res) => setTimeout(res, 150));
    }
    await service.from("audit_logs").insert({
      user_id: user.id, user_email: user.email ?? "", action_type: "stale_applications_closed", resource_type: "job_posting",
      resource_id: body.posting_id, success: true,
      metadata: { closed: (closed ?? []).length, expected: body.expected_count, text_them: body.text_them, sent, failed, skipped },
    });
    return json({ closed: (closed ?? []).length, sent, failed, skipped });
  } catch (e) {
    console.error("[recruiting-actions]", String(e));
    return json({ error: String(e) }, 500);
  }
});
