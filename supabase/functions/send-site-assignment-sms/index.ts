// Assignment texts: "Text site details" and "Send next step" (action next_step), plus join approvals.
// Staff-only (admin/manager/user). No punch link is ever sent from here; and no message carries the street address.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
import { sendJoinApproval } from '../_shared/joinApproval.ts';
import { handleNextStep, handleStepMedia } from '../_shared/nextStepSend.ts';
import { handleCheckinApprove } from '../_shared/checkinApprove.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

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
    // Approve someone unassigned for not checking in (admins and managers): preview, then approve with or without the text.
    if (body?.action === 'checkin_approve') {
      if (!roles?.some((r: any) => ["admin", "manager"].includes(r.role))) return json({ error: "Forbidden" }, 403);
      const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
      if (!anon) return json({ error: 'Service unavailable' }, 503);
      const userDb = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
      return handleCheckinApprove(service, userDb, { id: user.id, email: user.email ?? "" }, body);
    }
    // Send next step (after "Assign to site") and Text site details share one path: preview first, nothing goes out until
    // staff press Send. Admins and managers always; project staff only for site details on a project they belong to.
    if (body?.action === 'next_step_media') {
      const manager = !!roles?.some((r: any) => ["admin", "manager"].includes(r.role));
      return handleStepMedia(service, { id: user.id, email: user.email ?? "", admin: !!roles?.some((r: any) => r.role === "admin"), manager }, body);
    }
    if (body?.action === 'next_step') {
      const manager = !!roles?.some((r: any) => ["admin", "manager"].includes(r.role));
      if (!manager && body?.source !== 'site_details') return json({ error: "Forbidden" }, 403);
      return handleNextStep(service, { id: user.id, email: user.email ?? "", admin: !!roles?.some((r: any) => r.role === "admin"), manager }, authHeader, body);
    }
    // The earlier request shape (street address and punch link in the text) is retired: a page that was left open must reload.
    return json({ error: "This screen is out of date. Reload the page and try again." }, 409);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
