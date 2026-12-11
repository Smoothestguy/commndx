import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { markPersonnelApplicantContacted } from "../_shared/contactLog.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { createOnlyMode } from "../_shared/onboardingSendMode.ts";
import { revokeOlderOnboardingTokens } from '../_shared/onboardingTokenCleanup.ts';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { jobDetails, personLanguage, publicSiteUrl, sendTemplateEmail } from "../_shared/emailSend.ts";
import { employerHandlesOnboarding, personKind } from '../_shared/recruitingGate.ts';


interface OnboardingEmailRequest {
  personnelId: string;
  email: string;
  firstName: string;
  lastName: string;
  createOnly?: boolean;
  lang?: string;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { personnelId, email, firstName, lastName, createOnly, lang }: OnboardingEmailRequest = await req.json();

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
    // Agency and customer personnel are onboarded by their employer: no W-9 / direct-deposit link from us.
    if (employerHandlesOnboarding(await personKind(supabase, personnelId))) return new Response(JSON.stringify({ error: 'This person is employed by an agency or a customer. Their employer handles onboarding.', code: 'employer_onboarding' }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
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

    const onboardingUrl = `${publicSiteUrl()}/onboard/${token}`;
    // Language: the caller's choice when given, else the person's own (apply/profile language), else English.
    const language = lang === 'en' || lang === 'es' ? lang : await personLanguage(supabase, { personnelId, email });
    const job = await jobDetails(supabase, personnelId, language);
    const sent = await sendTemplateEmail(supabase, 'onboarding_link', language, email, { first_name: firstName, link: onboardingUrl, ...job });
    if (!sent.ok) {
      console.error("[Onboarding Email] Send failed:", sent.error);
      throw new Error(`Email sending failed: ${sent.error}`);
    }
    const emailResponse = { data: { id: sent.id } };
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

serve(handler);
