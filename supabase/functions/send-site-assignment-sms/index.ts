// Texts site assignment details + a personal self check-in link (/punch/:token) to personnel.
// Staff-only (admin/manager/user). Creates one site_checkin_tokens row per person.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
import { locationZone,localStamp } from '../_shared/locationTime.ts';
import { sendJoinApproval } from '../_shared/joinApproval.ts';
import { handleNextStep } from '../_shared/nextStepSend.ts';
import { randomToken, sha256Hex } from '../_shared/applyShortcuts.ts';
import { confirmationExpiry } from '../_shared/assignmentConfirm.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return json({ error: 'Service unavailable' }, 503);
    const service = createClient(url, key);
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);
    const { data: { user }, error: authErr } = await service.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);
    const { data: roles } = await service.from("user_roles").select("role").eq("user_id", user.id);
    if (!roles?.some((r: any) => ["admin", "manager", "user"].includes(r.role))) return json({ error: "Forbidden" }, 403);

    const body = await req.json().catch(() => ({}));
    if (body?.action === 'join_approval') return sendJoinApproval(service, user.id, body);
    // Send next step after "Assign to site": admins and managers only; nothing goes out until staff press Send.
    if (body?.action === 'next_step') {
      if (!roles?.some((r: any) => ["admin", "manager"].includes(r.role))) return json({ error: "Forbidden" }, 403);
      return handleNextStep(service, { id: user.id, email: user.email ?? "", admin: roles.some((r: any) => r.role === "admin") }, authHeader, body);
    }
    const { location_id, personnel_ids, report_at, include = {}, custom_note } = body ?? {};
    if (typeof location_id !== "string" || !UUID.test(location_id)) return json({ error: "location_id required" }, 400);
    if (!Array.isArray(personnel_ids) || personnel_ids.length === 0 || personnel_ids.length > 100 ||
      !personnel_ids.every((i: unknown) => typeof i === "string" && UUID.test(i))) {
      return json({ error: "personnel_ids must be 1-100 UUIDs" }, 400);
    }
    let reportAt: string | null = null;
    if (report_at != null && report_at !== "") {
      const d = new Date(String(report_at));
      if (isNaN(d.getTime())) return json({ error: "invalid report_at" }, 400);
      reportAt = d.toISOString();
    }
    const note = typeof custom_note === "string" ? custom_note.trim().slice(0, 300) : "";

    const { data: loc, error: locErr } = await service.from("project_locations")
      .select("name, address, city, state, zip, poc_name, poc_phone, timezone, project_id, status, demobe_date").eq("id", location_id).maybeSingle();
    if (locErr || !loc) return json({ error: "Location not found" }, 404);
    if(loc.status==='closed')return json({error:'Location is closed'},409);
    const {data:project,error:projectError}=await service.from('projects').select('*').eq('id',loc.project_id).single();if(projectError)throw projectError;const zone=locationZone(loc,project);
    const member=roles?.some((r:any)=>['admin','manager'].includes(r.role))?true:(await service.from('project_assignments').select('id').eq('project_id',loc.project_id).eq('user_id',user.id).limit(1)).data?.length;
    if(!member)return json({error:'Location access required'},403);
    const now=new Date().toISOString();const roster=await service.from('location_assignments').select('personnel_id').eq('location_id',location_id).eq('status','active').lte('assigned_at',now).or(`unassigned_at.is.null,unassigned_at.gt.${now}`).in('personnel_id',personnel_ids);
    if(roster.error)throw roster.error;if(personnel_ids.some((id:string)=>!roster.data?.some(a=>a.personnel_id===id)))return json({error:'Recipients must belong to this location’s active roster'},409);
    const addr = [loc.address, [loc.city, [loc.state, loc.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean).join(", ");

    const { data: people, error: pErr } = await service.from("personnel")
      .select("id, first_name, phone, applicant_id, sms_opted_out").in("id", personnel_ids);
    if (pErr) return json({ error: pErr.message }, 500);

    const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
    const twToken = Deno.env.get("TWILIO_AUTH_TOKEN");
    const from = Deno.env.get("TWILIO_PHONE_NUMBER");
    const siteUrl = (Deno.env.get("SITE_URL") || "https://fairfieldrg.com").replace(/\/$/, "");
    if (!sid || !twToken || !from) return json({ error: "Twilio not configured" }, 500);

    const results: any[] = [];
    for (const pid of personnel_ids) {
      const p: any = (people ?? []).find((x: any) => x.id === pid);
      if (!p) { results.push({ personnel_id: pid, status: "failed", reason: "not found" }); continue; }
      const checkAt=new Date().toISOString();const stillAssigned=await service.from('location_assignments').select('id').eq('location_id',location_id).eq('personnel_id',pid).eq('status','active').lte('assigned_at',checkAt).or(`unassigned_at.is.null,unassigned_at.gt.${checkAt}`).limit(1);
      if(stillAssigned.error||!stillAssigned.data?.length){results.push({personnel_id:pid,status:'failed',reason:'Not on active location roster'});continue;}
      if(p.sms_opted_out){results.push({personnel_id:pid,status:'skipped',reason:'SMS opted out'});continue;}
      if(p.applicant_id){const opt=await service.from('applicants').select('sms_opted_out').eq('id',p.applicant_id).single();if(opt.error)throw opt.error;if(opt.data.sms_opted_out){results.push({personnel_id:pid,status:'skipped',reason:'SMS opted out'});continue;}}
      const d = String(p.phone ?? "").replace(/\D/g, "");
      const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
      if (ten.length !== 10) { results.push({ personnel_id: pid, status: "failed", reason: "no valid phone" }); continue; }

      const { data: tok, error: tErr } = await service.from("site_checkin_tokens")
        .insert({ personnel_id: pid, location_id, report_at: reportAt, created_by: user.id }).select("id").single();
      if (tErr || !tok) { results.push({ personnel_id: pid, status: "failed", reason: tErr?.message ?? "token failed" }); continue; }

      let msg = `FRG: You're assigned to ${loc.name}`;
      if (include.address && addr) msg += `\n${addr}`;
      if (include.report_time && reportAt) msg += `\nReport: ${localStamp(reportAt,zone)}`;
      if (include.poc && (loc.poc_name || loc.poc_phone)) msg += `\nPOC: ${[loc.poc_name, loc.poc_phone].filter(Boolean).join(" ")}`;
      if (note) msg += `\n${note}`;
      // Optional personal confirmation link (/confirm/:token). The raw token exists only in this text;
      // the database keeps its hash, and the row is written only after the text was accepted for delivery.
      const confirmToken = include.confirm_link ? randomToken(24) : null;
      if (confirmToken) msg += `\nConfirm you got this: ${siteUrl}/confirm/${confirmToken}`;
      msg += `\nWhen you arrive, tap to check in: ${siteUrl}/punch/${tok.id}\nTap again when you leave to check out.`;

      let status = "sent", err: string | null = null, twilioSid: string | null = null;
      try {
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
          method: "POST",
          headers: { Authorization: `Basic ${btoa(`${sid}:${twToken}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ To: `+1${ten}`, From: from, Body: msg }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { status = "failed"; err = data?.message ?? `HTTP ${res.status}`; } else twilioSid = data?.sid ?? null;
      } catch (e) { status = "failed"; err = String(e); }

      if (confirmToken && status === "sent") {
        const row = { location_assignment_id: stillAssigned.data[0].id, location_id, personnel_id: pid, token_hash: await sha256Hex(confirmToken), report_at: reportAt,
          expires_at: confirmationExpiry(Date.now(), { demobeDate: (loc as any).demobe_date, reportAt }), sent_at: new Date().toISOString(), sent_by: user.id, updated_at: new Date().toISOString() };
        const prior = await service.from("assignment_confirmations").select("id, send_count, declined_at").eq("location_assignment_id", row.location_assignment_id).maybeSingle();
        // A resend keeps "confirmed"; someone who declined and was assigned again starts over.
        const saved = prior.data
          ? await service.from("assignment_confirmations").update({ ...row, send_count: (prior.data.send_count ?? 1) + 1, ...(prior.data.declined_at ? { declined_at: null, decline_reason: null, received_at: null, opened_at: null, shift_choice: null } : { opened_at: null }) }).eq("id", prior.data.id)
          : await service.from("assignment_confirmations").insert(row);
        if (prior.error || saved.error) console.error("[site-sms] confirmation save failed", (prior.error ?? saved.error)?.code);
      }
      if (p.applicant_id) {
        const { error: logErr } = await service.from("applicant_messages").insert({
          applicant_id: p.applicant_id, channel: "sms", body: 'Site assignment notification (private check-in link omitted)', status, error: err, twilio_sid: twilioSid, created_by: user.id,
        });
        if (logErr) console.error("[site-sms] log failed", logErr.message);
      }
      results.push({ personnel_id: pid, status, reason: err ?? undefined, confirm_link: !!confirmToken && status === "sent" });
    }
    return json({ results });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
