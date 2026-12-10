import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { markPersonnelApplicantContacted } from "../_shared/contactLog.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { createOnlyMode } from "../_shared/onboardingSendMode.ts";
import { revokeOlderOnboardingTokens } from '../_shared/onboardingTokenCleanup.ts';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { ctaButton, preheader, stripHtmlToText } from "../_shared/applicant-email.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

interface OnboardingEmailRequest {
  personnelId: string;
  email: string;
  firstName: string;
  lastName: string;
  createOnly?: boolean;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { personnelId, email, firstName, lastName, createOnly }: OnboardingEmailRequest = await req.json();

    console.log("[Onboarding Email] Received request for personnel:", personnelId);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseServiceKey) throw new Error('Missing onboarding configuration');
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const onlyCreate = createOnlyMode(createOnly);
    const authHeader = req.headers.get('Authorization');
    const bearer = (authHeader ?? '').replace(/^Bearer /, '');
    // Preserve the existing authenticated registration-approval service call.
    if (onlyCreate || bearer !== supabaseServiceKey) {
      const { data: auth, error: authError } = await supabase.auth.getUser(bearer);
      if (authError || !auth.user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
      const { data: roles } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id).in('role', ['admin', 'manager']);
      if (!roles?.length) return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: corsHeaders });
    }
    if (typeof personnelId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(personnelId) || typeof email !== 'string' || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof firstName !== 'string' || firstName.length > 255 || typeof lastName !== 'string' || lastName.length > 255) return new Response(JSON.stringify({ error: 'Invalid recipient' }), { status: 400, headers: corsHeaders });
    const token = crypto.randomUUID();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 21);

    const { data: tokenRow, error: tokenError } = await supabase
      .from("personnel_onboarding_tokens")
      .insert({
        personnel_id: personnelId,
        token: token,
        expires_at: expiresAt.toISOString(),
      }).select("id").single();

    if (tokenError) {
      console.error("[Onboarding Email] Error creating token:", tokenError);
      throw tokenError;
    }

    if (onlyCreate) {
      await revokeOlderOnboardingTokens(supabase, personnelId, tokenRow.id);
      return new Response(JSON.stringify({ success: true, token, expiresAt: expiresAt.toISOString() }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const siteUrl = (Deno.env.get("SITE_URL") || "https://fairfieldrg.com").trim();
    const onboardingUrl = encodeURI(`${siteUrl}/onboard/${token}`);

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background:#ffffff;">
  ${preheader("Complete your Fairfield onboarding — takes about 10 minutes.")}
  <div style="background: #ffffff; padding: 30px 20px; border: 1px solid #e5e7eb; border-radius: 12px;">
    <h1 style="color:#1d4ed8; margin:0 0 16px; font-size:22px;">Your Fairfield onboarding link</h1>
    <p style="font-size: 16px;">Hi ${firstName},</p>
    <p>Your application has been approved. To complete your onboarding with Fairfield, please provide the following documentation.</p>
    <div style="background: #f8fafc; padding: 20px; border-radius: 8px; margin: 20px 0;">
      <h3 style="margin-top: 0; color: #1e40af; font-size:15px;">Required Information</h3>
      <ul style="margin: 0; padding-left: 20px;">
        <li style="margin-bottom: 6px;">Social Security Number &amp; card</li>
        <li style="margin-bottom: 6px;">Work authorization documents</li>
        <li style="margin-bottom: 6px;">Emergency contact information</li>
        <li style="margin-bottom: 6px;">Address &amp; contact details</li>
      </ul>
    </div>
    ${ctaButton(onboardingUrl, "Start Onboarding →")}
    <p style="color: #6b7280; font-size: 14px;">This link is valid for 21 days. If you have questions, reply to this email.</p>
  </div>
</body>
</html>`;

    const text = `Hi ${firstName},

Your application has been approved. Please complete your Fairfield onboarding here:

${onboardingUrl}

Required information:
- Social Security Number and card
- Work authorization documents
- Emergency contact information
- Address and contact details

This link is valid for 21 days. Reply to this email if you have questions.`;

    const emailResponse = await resend.emails.send({
      from: "Fairfield Response Group <admin@fairfieldrg.com>",
      to: [email],
      reply_to: "admin@fairfieldrg.com",
      subject: "Your Fairfield onboarding link — action needed",
      html,
      text,
    });

    if (emailResponse.error) {
      console.error("[Onboarding Email] Resend error:", emailResponse.error);
      throw new Error(`Email sending failed: ${emailResponse.error.message}`);
    }
    await revokeOlderOnboardingTokens(supabase, personnelId, tokenRow.id);
    await markPersonnelApplicantContacted(supabase, personnelId, null);

    if (emailResponse.data?.id && tokenRow) {
      const { error: trackingError } = await supabase.from('onboarding_email_deliveries').insert({ personnel_id: personnelId, token_id: tokenRow.id, resend_id: emailResponse.data.id });
      if (trackingError) console.error('Onboarding delivery tracking failed:', trackingError.message);
    }

    try {
      await fetch(`${supabaseUrl}/functions/v1/create-admin-notification`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${supabaseServiceKey}`,
        },
        body: JSON.stringify({
          notification_type: "onboarding_email_sent",
          title: `Onboarding Email Sent: ${firstName} ${lastName}`,
          message: `Onboarding documentation link sent to ${email}. Link expires in 21 days.`,
          link_url: `/personnel/${personnelId}`,
          related_id: personnelId,
          metadata: {
            personnel_name: `${firstName} ${lastName}`,
            personnel_email: email,
            token_expires: expiresAt.toISOString(),
          },
        }),
      });
    } catch (notifError) {
      console.error("[Onboarding Email] Failed to send admin notification:", notifError);
    }

    return new Response(
      JSON.stringify({ success: true, token, emailId: emailResponse.data?.id }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("[Onboarding Email] Error:", errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

// stripHtmlToText imported for potential reuse
void stripHtmlToText;

serve(handler);
