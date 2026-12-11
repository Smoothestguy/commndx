import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { isNoEmail } from "../_shared/noEmail.ts";
import { personLanguage, publicSiteUrl, sendTemplateEmail } from "../_shared/emailSend.ts";
import { markApplicantsContacted } from "../_shared/contactLog.ts";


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

    const editUrl = `${publicSiteUrl()}/apply/edit/${editToken}`;
    const positionTitle = application.job_postings?.project_task_orders?.title || "";
    const projectName = application.job_postings?.project_task_orders?.projects?.name || "";
    const language = await personLanguage(supabase, { applicantId: applicant.id });
    const sent = await sendTemplateEmail(supabase, 'application_edit', language, applicant.email,
      { first_name: applicant.first_name, position: positionTitle, project: projectName, link: editUrl },
      { requested: (missingFields ?? []).map((f) => String(f).slice(0, 200)), note: adminMessage });
    const emailResponse = sent.ok ? { data: { id: sent.id }, error: null } : { data: null, error: { message: sent.error ?? "send failed" } };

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
