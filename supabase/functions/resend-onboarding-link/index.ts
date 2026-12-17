import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { markPersonnelApplicantContacted } from "../_shared/contactLog.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { jobDetails, personLanguage, publicSiteUrl, sendTemplateEmail } from "../_shared/emailSend.ts";
import { employerHandlesOnboarding, personKind } from "../_shared/recruitingGate.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ResendLinkRequest {
  email: string;
}

/** One staff notice per email address per hour for a request that leads nowhere (unknown email or onboarding
 *  already finished), so repeated requests cannot flood the notifications. If the check fails, no notice is written. */
// deno-lint-ignore no-explicit-any
async function noticeOnce(db: any, email: string): Promise<boolean> {
  try {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email)));
    const hash = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const { data, error } = await db.rpc("attempt_once", { p_action: "resend_link_notice", p_subject: `email:${hash}`, p_minutes: 60 });
    return !error && data === true;
  } catch { return false; }
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email }: ResendLinkRequest = await req.json();

    if (!email || typeof email !== "string") {
      return new Response(
        JSON.stringify({ error: "Email is required" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    console.log("[Resend Onboarding] Request for email:", normalizedEmail);

    // Create Supabase client with service role for database operations
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Look up personnel by email
    const { data: personnel, error: personnelError } = await supabase
      .from("personnel")
      .select("id, first_name, last_name, email, onboarding_status")
      .ilike("email", normalizedEmail)
      .single();

    if (personnelError || !personnel) {
      console.log("[Resend Onboarding] No personnel found for email:", normalizedEmail);
      // Log failed attempt (at most one notice per email per hour)
      if (await noticeOnce(supabase, normalizedEmail)) await supabase.from("admin_notifications").insert({
        notification_type: "onboarding_link_request_failed",
        title: "Onboarding Link Request - Not Found",
        message: `Someone requested a new onboarding link for ${normalizedEmail} but no personnel record was found.`,
        user_id: "00000000-0000-0000-0000-000000000000", // System notification
        metadata: { requested_email: normalizedEmail, reason: "not_found" },
      });
      
      // Return success to prevent email enumeration
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "If an account exists with this email, a new onboarding link will be sent." 
        }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Check if onboarding is already completed
    if (personnel.onboarding_status === "completed") {
      console.log("[Resend Onboarding] Onboarding already completed for:", normalizedEmail);
      if (await noticeOnce(supabase, normalizedEmail)) await supabase.from("admin_notifications").insert({
        notification_type: "onboarding_link_request_completed",
        title: "Onboarding Link Request - Already Complete",
        message: `${personnel.first_name} ${personnel.last_name} (${normalizedEmail}) requested a new link but onboarding is already completed.`,
        user_id: "00000000-0000-0000-0000-000000000000",
        link_url: `/personnel/${personnel.id}`,
        related_id: personnel.id,
        metadata: { personnel_name: `${personnel.first_name} ${personnel.last_name}` },
      });
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "If an account exists with this email, a new onboarding link will be sent." 
        }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Agency and customer personnel are onboarded by their employer: no link from us (same neutral answer, no enumeration).
    if (employerHandlesOnboarding(await personKind(supabase, personnel.id))) {
      return new Response(JSON.stringify({ success: true, message: "If an account exists with this email, a new onboarding link will be sent." }), { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    // Check for rate limiting - only allow one request per hour per email
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recentTokens, error: recentError } = await supabase
      .from("personnel_onboarding_tokens")
      .select("created_at")
      .eq("personnel_id", personnel.id)
      .gte("created_at", oneHourAgo)
      .order("created_at", { ascending: false })
      .limit(1);

    if (!recentError && recentTokens && recentTokens.length > 0) {
      console.log("[Resend Onboarding] Rate limited - recent token exists for:", normalizedEmail);
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "If an account exists with this email, a new onboarding link will be sent." 
        }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Generate a new token
    const token = crypto.randomUUID();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 21);

    const { data: tokenRow, error: tokenError } = await supabase
      .from("personnel_onboarding_tokens")
      .insert({
        personnel_id: personnel.id,
        token: token,
        expires_at: expiresAt.toISOString(),
      }).select("id").single();

    if (tokenError) {
      console.error("[Resend Onboarding] Error creating token:", tokenError);
      throw tokenError;
    }

    console.log("[Resend Onboarding] Token created for:", personnel.id);

    const onboardingUrl = `${publicSiteUrl()}/onboard/${token}`;
    const language = await personLanguage(supabase, { personnelId: personnel.id, email: personnel.email });
    const job = await jobDetails(supabase, personnel.id, language);
    const sent = await sendTemplateEmail(supabase, 'onboarding_resend', language, personnel.email, { first_name: personnel.first_name, link: onboardingUrl, ...job });
    if (!sent.ok) {
      console.error("[Resend Onboarding] Send failed:", sent.error);
      throw new Error(`Email sending failed: ${sent.error}`);
    }
    const emailResponse = { data: { id: sent.id } };
    // Delivery tracking, the same record staff-sent links get.
    if (sent.id && tokenRow?.id) {
      const { error: trackingError } = await supabase.from('onboarding_email_deliveries').insert({ personnel_id: personnel.id, token_id: tokenRow.id, resend_id: sent.id });
      if (trackingError) console.error('[Resend Onboarding] Delivery tracking failed:', trackingError.message);
    }

    console.log("[Resend Onboarding] Email sent successfully, ID:", emailResponse.data?.id);
    await markPersonnelApplicantContacted(supabase, personnel.id, null);

    // Log the successful resend
    await supabase.from("admin_notifications").insert({
      notification_type: "onboarding_link_resent",
      title: `Onboarding Link Resent: ${personnel.first_name} ${personnel.last_name}`,
      message: `A new onboarding link was sent to ${personnel.email} at their request. Link expires in 21 days.`,
      user_id: "00000000-0000-0000-0000-000000000000",
      link_url: `/personnel/${personnel.id}`,
      related_id: personnel.id,
      metadata: {
        personnel_name: `${personnel.first_name} ${personnel.last_name}`,
        personnel_email: personnel.email,
        token_expires: expiresAt.toISOString(),
      },
    });

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: "If an account exists with this email, a new onboarding link will be sent." 
      }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("[Resend Onboarding] Error:", errorMessage);
    return new Response(
      JSON.stringify({ error: "Failed to process request. Please try again later." }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
