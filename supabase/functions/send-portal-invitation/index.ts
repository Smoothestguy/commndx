import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { personLanguage, publicSiteUrl, sendTemplateEmail } from "../_shared/emailSend.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface PortalInvitationRequest {
  personnelId?: string;
  personnelName: string;
  email: string;
  token: string;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "No authorization header - please log in again" }),
        { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      console.error("Auth error:", userError?.message || "No user found");
      return new Response(
        JSON.stringify({ error: "Session expired - please log out and log back in" }),
        { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Verify user is admin or manager
    const { data: userRole } = await supabaseClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .single();

    if (!userRole || !["admin", "manager"].includes(userRole.role)) {
      throw new Error("Only admins and managers can send portal invitations");
    }

    const { personnelId, personnelName, email, token }: PortalInvitationRequest = await req.json();
    if (typeof email !== "string" || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof token !== "string" || !/^[A-Za-z0-9_-]{8,200}$/.test(token)) {
      return new Response(JSON.stringify({ error: "Invalid invitation" }), { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const inviteLink = `${publicSiteUrl()}/portal/accept-invite/${token}`;
    const language = await personLanguage(admin, { personnelId: typeof personnelId === "string" ? personnelId : null, email });
    const sent = await sendTemplateEmail(admin, 'portal_invitation', language, email, { first_name: String(personnelName ?? "").trim().split(/\s+/)[0] ?? "", link: inviteLink });
    if (!sent.ok) {
      console.error("Email failed to send:", sent.error);
      throw new Error(`Failed to send email: ${sent.error}`);
    }
    const emailResponse = { id: sent.id };

    console.log("Portal invitation email sent successfully:", emailResponse);

    return new Response(JSON.stringify({ success: true, emailResponse }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error sending portal invitation:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
