import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { isNoEmail } from "../_shared/noEmail.ts";
import { ctaButton, preheader } from "../_shared/applicant-email.ts";
import { markApplicantsContacted } from "../_shared/contactLog.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface EditRequestPayload {
  applicationId: string;
  missingFields: string[];
  adminMessage?: string;
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Staff only: this sends email to an applicant and reopens their application, so the caller must be signed-in recruiting staff.
    const authClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const bearer = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: { user: caller } } = bearer ? await authClient.auth.getUser(bearer) : { data: { user: null } };
    if (!caller) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }
    const { data: callerRoles } = await authClient.from("user_roles").select("role").eq("user_id", caller.id);
    if (!callerRoles?.some((r: { role: string }) => ["admin", "manager", "user"].includes(r.role))) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    const { applicationId, missingFields, adminMessage }: EditRequestPayload = await req.json();
    if (typeof applicationId !== "string" || !/^[0-9a-f-]{36}$/i.test(applicationId) || (missingFields != null && !Array.isArray(missingFields)) || (adminMessage != null && (typeof adminMessage !== "string" || adminMessage.length > 4000))) {
      return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    console.log("[Edit Request] Received request for application:", applicationId);
    console.log("[Edit Request] Missing fields:", missingFields);

    // Create Supabase client with service role
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch the application with applicant data
    const { data: application, error: fetchError } = await supabase
      .from("applications")
      .select(`
        *,
        applicants (
          id,
          first_name,
          last_name,
          email,
          phone
        ),
        job_postings (
          public_token,
          project_task_orders (
            title,
            projects:project_id (name)
          )
        )
      `)
      .eq("id", applicationId)
      .single();

    if (fetchError || !application) {
      console.error("[Edit Request] Error fetching application:", fetchError);
      throw new Error("Application not found");
    }

    const applicant = application.applicants;
    if (!applicant?.email || isNoEmail(applicant.email)) {
      throw new Error("Applicant email not found");
    }

    // Generate a secure edit token
    const editToken = crypto.randomUUID();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 14); // 14 days expiry

    // Update application with edit token and status
    const { error: updateError } = await supabase
      .from("applications")
      .update({
        status: "needs_info",
        edit_token: editToken,
        edit_token_expires_at: expiresAt.toISOString(),
        missing_fields: missingFields,
        admin_message: adminMessage || null,
      })
      .eq("id", applicationId);

    if (updateError) {
      console.error("[Edit Request] Error updating application:", updateError);
      throw updateError;
    }

    console.log("[Edit Request] Application updated with edit token");

    // Build edit URL - ensure clean URL without whitespace
    const siteUrl = (Deno.env.get("SITE_URL") || "https://your-app.lovable.app").trim();
    const editUrl = encodeURI(`${siteUrl}/apply/edit/${editToken}`);

    console.log("[Edit Request] Generated edit URL:", editUrl);

    // Get position info
    const positionTitle = application.job_postings?.project_task_orders?.title || "the position";
    const projectName = application.job_postings?.project_task_orders?.projects?.name || "";

    // Send the email
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background:#ffffff;">
  ${preheader("Update your Fairfield application — a couple more details needed.")}
  <div style="background: #ffffff; padding: 30px 20px; border: 1px solid #e5e7eb; border-radius: 12px;">
    <h1 style="color:#1d4ed8; margin:0 0 16px; font-size:22px;">Please update your application</h1>
    <p style="font-size: 16px;">Hi ${applicant.first_name},</p>
    <p>We're reviewing your application for <strong>${positionTitle}</strong>${projectName ? ` at ${projectName}` : ""} and need a bit more information to move forward.</p>
    ${adminMessage ? `<div style="background: #f8fafc; padding: 16px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #1d4ed8;">
      <p style="margin: 0; font-style: italic;">${adminMessage}</p>
    </div>` : ""}
    <div style="background: #f8fafc; padding: 20px; border-radius: 8px; margin: 20px 0;">
      <h3 style="margin-top: 0; color: #1e40af; font-size:15px;">Please update the following</h3>
      <ul style="margin: 0; padding-left: 20px;">
        ${missingFields.map(field => `<li style="margin-bottom: 6px;">${field}</li>`).join("")}
      </ul>
    </div>
    ${ctaButton(editUrl, "Update My Application →")}
    <p style="color: #6b7280; font-size: 14px;">This link is valid for 14 days. Your previous responses are saved and will be pre-filled.</p>
  </div>
</body>
</html>`;

    const text = `Hi ${applicant.first_name},

We're reviewing your application for ${positionTitle}${projectName ? ` at ${projectName}` : ""} and need a bit more information to move forward.

${adminMessage ? `Note from our team: ${adminMessage}\n\n` : ""}Please update the following:
${missingFields.map(f => `- ${f}`).join("\n")}

Update your application here:
${editUrl}

This link is valid for 14 days. Your previous responses are saved and will be pre-filled.`;

    const emailResponse = await resend.emails.send({
      from: "Fairfield <admin@fairfieldrg.com>",
      to: [applicant.email],
      reply_to: "admin@fairfieldrg.com",
      subject: "Please update your Fairfield application — action needed",
      html,
      text,
    });

    // Check if email sending failed
    if (emailResponse.error) {
      console.error("[Edit Request] Email failed to send:", emailResponse.error);
      return new Response(
        JSON.stringify({ 
          success: false,
          error: "Failed to send email", 
          emailError: emailResponse.error.message,
          editToken,
          applicationUpdated: true
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    console.log("[Edit Request] Email sent successfully:", emailResponse.data);
    // Contact log: the applicant was reached about this application.
    await markApplicantsContacted(supabase, [applicant.id], caller.id);

    return new Response(
      JSON.stringify({ success: true, editToken }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("[Edit Request] Error:", errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
