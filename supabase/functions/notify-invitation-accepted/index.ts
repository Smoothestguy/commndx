import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { escapeHtml as esc, invitationNoticeAllowed, isUuid } from "../_shared/callerRules.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Public on purpose: the person accepting an invitation may not be signed in yet. So nothing in the request is
// believed except the invitation id. The email, name and role come from the saved invitation, it must have been
// accepted within the last hour, and each invitation is announced at most once.
const done = (sent: boolean) =>
  new Response(JSON.stringify({ success: true, sent }), { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } });

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const body = await req.json().catch(() => null);
    const invitationId = body?.invitationId;
    if (!isUuid(invitationId)) {
      return new Response(JSON.stringify({ error: "Invalid invitation" }), { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    const { data: invitation } = await supabase
      .from("invitations")
      .select("id, email, role, invited_by, status, used_at")
      .eq("id", invitationId)
      .maybeSingle();

    // Same quiet answer whether the invitation exists or not.
    if (!invitation || !invitationNoticeAllowed(invitation)) return done(false);

    // One announcement per invitation, even for two requests at the same moment. If the check fails, nothing is sent.
    const { data: first, error: onceError } = await supabase.rpc("attempt_once", { p_action: "invite_accepted_notice", p_subject: invitationId, p_minutes: 2880 });
    if (onceError || first !== true) {
      if (onceError) console.error("Once-only check failed:", onceError.message);
      return done(false);
    }

    const { data: adminProfile } = await supabase
      .from("profiles")
      .select("email, first_name, last_name")
      .eq("id", invitation.invited_by)
      .maybeSingle();
    if (!adminProfile?.email) return done(false);

    const { data: newProfile } = await supabase
      .from("profiles")
      .select("first_name, last_name")
      .eq("email", invitation.email)
      .limit(1)
      .maybeSingle();

    const adminName = adminProfile.first_name && adminProfile.last_name
      ? `${adminProfile.first_name} ${adminProfile.last_name}`
      : adminProfile.email;
    const newUserEmail = String(invitation.email);
    const newUserName = `${newProfile?.first_name ?? ""} ${newProfile?.last_name ?? ""}`.trim() || newUserEmail;
    const role = String(invitation.role);

    const emailResponse = await resend.emails.send({
      from: "Fairfield <admin@fairfieldrg.com>",
      to: [adminProfile.email],
      subject: "User Invitation Accepted",
      html: `
        <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #2563eb; margin-bottom: 16px;">Invitation Accepted</h2>
          <p style="color: #374151; margin-bottom: 16px;">
            Hi ${esc(adminName)},
          </p>
          <p style="color: #374151; margin-bottom: 16px;">
            Great news! A user has accepted your invitation and created their account.
          </p>
          <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 24px 0;">
            <p style="margin: 0 0 8px 0; color: #6b7280; font-size: 14px;">New User Details:</p>
            <p style="margin: 4px 0; color: #111827;"><strong>Name:</strong> ${esc(newUserName)}</p>
            <p style="margin: 4px 0; color: #111827;"><strong>Email:</strong> ${esc(newUserEmail)}</p>
            <p style="margin: 4px 0; color: #111827;"><strong>Role:</strong> <span style="text-transform: capitalize;">${esc(role)}</span></p>
            <p style="margin: 4px 0; color: #111827;"><strong>Joined:</strong> ${new Date().toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            })}</p>
          </div>
          <p style="color: #374151; margin-bottom: 16px;">
            The user can now access the system with their assigned ${esc(role)} role.
          </p>
          <p style="color: #6b7280; font-size: 14px; margin-top: 32px;">
            Best regards,<br>
            Fairfield Team
          </p>
        </div>
      `,
    });
    if ((emailResponse as { error?: { message?: string } })?.error) console.error("Invitation notice not sent:", (emailResponse as { error?: { message?: string } }).error?.message);

    return done(true);
  } catch (error: any) {
    console.error("Error in notify-invitation-accepted function:", error?.message ?? "error");
    return new Response(
      JSON.stringify({ error: "Could not process the request" }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
