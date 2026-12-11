// Sends re-apply SMS to a curated list of past workers (applicants + personnel).
// Admins/managers only. Reuses the same Twilio env used by invite-applicants-sms.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3.23.8";
import { markApplicantsContacted } from "../_shared/contactLog.ts";
import { NOT_RECRUITABLE, recruitingGate } from "../_shared/recruitingGate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface Recipient {
  name: string;
  phone: string;
  applicantId?: string | null;
  personnelId?: string | null;
}

interface Req {
  recipients: Recipient[];
  message: string; // may include {name} and {link}
  link: string;
}

interface Result {
  name: string;
  phone: string;
  status: "sent" | "failed" | "skipped";
  error?: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "No authorization header" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const client = createClient(url, key);

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authErr } = await client.auth.getUser(token);
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: roles } = await client.from("user_roles").select("role").eq("user_id", user.id);
    const allowed = roles?.some((r: any) => ["admin", "manager"].includes(r.role));
    if (!allowed) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const raw = await req.json().catch(() => null);
    // deno-lint-ignore no-explicit-any
    if ((raw as any)?.mode === "recall") return await sendRecall(client, user, raw);
    // Free-form recipients and text are no longer accepted: every invite goes through "Invite candidates",
    // where the server picks the people and writes each text.
    if ((raw as { mode?: string } | null)?.mode !== "recall") {
      return new Response(JSON.stringify({ error: "This way of sending invites was retired. Use Invite candidates." }), {
        status: 410, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const body = raw as Req;
    if (!body?.recipients?.length || !body?.message || !body?.link) {
      return new Response(JSON.stringify({ error: "Missing fields" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (body.recipients.length > 100) {
      return new Response(JSON.stringify({ error: "Too many recipients (max 100)" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
    const authTok = Deno.env.get("TWILIO_AUTH_TOKEN");
    const from = Deno.env.get("TWILIO_PHONE_NUMBER");
    if (!sid || !authTok || !from) {
      return new Response(JSON.stringify({ error: "Twilio not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const results: Result[] = [];
    const contactedApplicantIds: string[] = [];
    // Only our contract labor and applicants get recruiting texts.
    const gate = await recruitingGate(client, { phones: body.recipients.map((r) => r.phone) });
    for (const r of body.recipients) {
      if (!r.phone) {
        results.push({ name: r.name, phone: "", status: "skipped", error: "no phone" });
        continue;
      }
      if (gate.phone(r.phone)) { results.push({ name: r.name, phone: "", status: "skipped", error: `not sent: ${NOT_RECRUITABLE}` }); continue; }
      let to = r.phone.replace(/[^\d+]/g, "");
      if (!to.startsWith("+")) {
        if (to.length === 10) to = "+1" + to;
        else if (to.length === 11 && to.startsWith("1")) to = "+" + to;
        else to = "+" + to;
      }
      const finalMsg = body.message
        .replaceAll("{name}", r.name || "")
        .replaceAll("{link}", body.link);
      try {
        const twRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${btoa(`${sid}:${authTok}`)}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({ To: to, From: from, Body: finalMsg }),
          }
        );
        const tw = await twRes.json();
        if (!twRes.ok) {
          results.push({ name: r.name, phone: to, status: "failed", error: tw?.message || `HTTP ${twRes.status}` });
        } else {
          results.push({ name: r.name, phone: to, status: "sent" });
          if (r.applicantId) contactedApplicantIds.push(r.applicantId);
        }
      } catch (e) {
        results.push({ name: r.name, phone: to, status: "failed", error: String(e) });
      }
    }

    await markApplicantsContacted(client, contactedApplicantIds, user.id);

    const sent = results.filter(r => r.status === "sent").length;
    const failed = results.filter(r => r.status === "failed").length;
    const skipped = results.filter(r => r.status === "skipped").length;
    return new Response(JSON.stringify({ sent, failed, skipped, results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

// ---- Recall: text ranked past workers for one task order ----
// The browser sends only personnel ids. Phone numbers, consent, opt-out and do-not-rehire are resolved
// here from the same ranked list the screen shows; people linked to an applicant get a personal ?inv= link.
const RecallBody = z.object({
  mode: z.literal("recall"),
  task_order_id: z.string().uuid(),
  personnel_ids: z.array(z.string().uuid()).min(1).max(50),
  message: z.string().trim().min(1).max(1000),
});

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any
async function sendRecall(client: any, user: { id: string; email?: string }, raw: unknown): Promise<Response> {
  const parsed = RecallBody.safeParse(raw);
  if (!parsed.success) return jsonRes({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;

  const { data: posting } = await client.from("job_postings")
    .select("id, public_token, is_open").eq("task_order_id", body.task_order_id)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!posting?.public_token) return jsonRes({ error: "Create the posting and apply link first" }, 409);
  if (!posting.is_open) return jsonRes({ error: "This posting is closed. Reopen it before texting past workers." }, 409);

  const { data: rows, error } = await client.rpc("_recall_candidates_core", { p_task_order_id: body.task_order_id })
    .in("personnel_id", body.personnel_ids).order("rank");
  if (error) return jsonRes({ error: error.message }, 500);
  const wanted = new Set(body.personnel_ids);
  // deno-lint-ignore no-explicit-any
  const byPerson = new Map<string, any>();
  // deno-lint-ignore no-explicit-any
  for (const r of (rows ?? []) as any[]) if (wanted.has(r.personnel_id) && !byPerson.has(r.personnel_id)) byPerson.set(r.personnel_id, r);

  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const authTok = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_PHONE_NUMBER");
  if (!sid || !authTok || !from) return jsonRes({ error: "Twilio not configured" }, 500);
  const site = (Deno.env.get("SITE_URL") || "https://fairfieldrg.com").replace(/\/$/, "");

  const results: { personnel_id: string; status: "sent" | "failed" | "skipped"; error?: string }[] = [];
  const recallGate = await recruitingGate(client, { personnelIds: body.personnel_ids, phones: [...byPerson.values()].map((r) => r.phone) });
  const seenPhones = new Set<string>();
  for (const id of body.personnel_ids) {
    const r = byPerson.get(id);
    if (!r) { results.push({ personnel_id: id, status: "skipped", error: "not on the recall list" }); continue; }
    if (recallGate.blocks({ personnelId: id, phone: r.phone })) { results.push({ personnel_id: id, status: "skipped", error: `not sent: ${NOT_RECRUITABLE}` }); continue; }
    if (!r.can_text) { results.push({ personnel_id: id, status: "skipped", error: r.cant_text_reason ?? "cannot text" }); continue; }
    if (seenPhones.has(r.phone)) { results.push({ personnel_id: id, status: "skipped", error: "same phone as another person" }); continue; }
    seenPhones.add(r.phone);

    const base = `${site}/apply/${posting.public_token}`;
    let link = `${base}?src=recall`;
    let inviteId: string | null = null;
    if (r.applicant_id) {
      const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      const { data: inv, error: invErr } = await client.from("quick_apply_invites").insert({
        applicant_id: r.applicant_id, job_posting_id: posting.id, token, phone: r.phone,
        message: body.message, created_by: user.id, expires_at: new Date(Date.now() + 14 * 86400000).toISOString(),
        source: "recall",
      }).select("id").single();
      if (!invErr && inv) { inviteId = inv.id; link = `${base}?inv=${token}`; }
      else console.error("[recall] invite link failed", invErr?.message);
    }
    const text = body.message
      .replaceAll("{first_name}", r.first_name ?? "").replaceAll("{name}", r.full_name ?? "").replaceAll("{link}", link);
    let ok = false, errText: string | null = null, twSid: string | null = null, code: number | undefined;
    try {
      const twRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${btoa(`${sid}:${authTok}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ To: `+1${r.phone}`, From: from, Body: text }),
      });
      const tw = await twRes.json().catch(() => ({}));
      ok = twRes.ok; twSid = tw?.sid ?? null; code = tw?.code;
      if (!ok) errText = tw?.message || `HTTP ${twRes.status}`;
    } catch (e) { errText = String(e); }

    if (r.applicant_id) {
      if (ok && inviteId) await client.from("quick_apply_invites").update({ sent_at: new Date().toISOString() }).eq("id", inviteId);
      if (!ok && inviteId) await client.from("quick_apply_invites").delete().eq("id", inviteId);
      if (code === 21610) await client.from("applicants").update({ sms_opted_out: true }).eq("id", r.applicant_id);
      const { error: logErr } = await client.from("applicant_messages").insert({
        applicant_id: r.applicant_id, job_posting_id: posting.id, channel: "sms", body: text,
        status: ok ? "sent" : "failed", error: errText, twilio_sid: twSid, created_by: user.id,
      });
      if (logErr) console.error("[recall] log failed", logErr.message);
    }
    results.push({ personnel_id: id, status: ok ? "sent" : "failed", ...(errText ? { error: errText } : {}) });
    await new Promise((res) => setTimeout(res, 150));
  }
  const count = (s: string) => results.filter((x) => x.status === s).length;
  await client.from("audit_logs").insert({
    user_id: user.id, user_email: user.email ?? "", action_type: "recall_text_sent", resource_type: "task_order",
    resource_id: body.task_order_id, success: true,
    metadata: { requested: body.personnel_ids.length, sent: count("sent"), failed: count("failed"), skipped: count("skipped") },
  });
  return jsonRes({ sent: count("sent"), failed: count("failed"), skipped: count("skipped"), results });
}
