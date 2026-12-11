import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.86.0';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { sendDemoSms } from './demo.ts';
import { noticeBlocked, NOTICE_SKIP } from '../_shared/noticeGate.ts';

interface SMSRequest {
  recipientType: 'customer' | 'personnel' | 'applicant';
  recipientId: string;
  recipientName: string;
  recipientPhone: string;
  content: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      console.error("No authorization header provided");
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      console.error("User authentication failed:", userError);
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Check user role
    const { data: roleData, error: roleError } = await supabaseClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .single();

    if (roleError) {
      console.error("Error fetching user role:", roleError);
    }

    if (!roleData || !['admin', 'manager'].includes(roleData.role)) {
      return new Response(JSON.stringify({ error: "Only admins and managers can send messages" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const body = await req.json();
    if (body?.action === 'send_punch_demo') {
      const result = await sendDemoSms(body, roleData.role, {
        accountSid: Deno.env.get('TWILIO_ACCOUNT_SID'), authToken: Deno.env.get('TWILIO_AUTH_TOKEN'), from: Deno.env.get('TWILIO_PHONE_NUMBER'), siteUrl: Deno.env.get('SITE_URL') || 'https://fairfieldrg.com',
      });
      return new Response(JSON.stringify(result.body), { status: result.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const { recipientType, recipientId, recipientName, recipientPhone, content }: SMSRequest = body;

    // Validate required fields
    if (!recipientType || !recipientId || !recipientName || !recipientPhone || !content) {
      return new Response(JSON.stringify({ 
        error: "Missing required fields",
        errorCode: "missing_fields",
        errorTitle: "Missing Information",
        errorDescription: "Required message details are missing."
      }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Validate phone number format (basic check)
    const cleanPhone = recipientPhone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      return new Response(JSON.stringify({ 
        error: "Invalid phone number format",
        errorCode: "invalid_number",
        errorTitle: "Invalid Phone Number",
        errorDescription: "The phone number format is incorrect. Please verify the recipient's contact details."
      }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Never text someone who opted out (applicant or worker record, or any record on the same number).
    const { data: blocked, error: blockedErr } = await supabaseClient.rpc("sms_blocked_for", {
      p_type: recipientType, p_id: recipientId, p_phone: recipientPhone,
    });
    if (blockedErr || blocked === true) {
      return new Response(JSON.stringify({
        error: blockedErr ? "Could not confirm text consent" : "Recipient opted out of texts",
        errorCode: "opted_out",
        errorTitle: blockedErr ? "Could not check opt-out status" : "Opted out of texts",
        errorDescription: blockedErr
          ? "We could not confirm this person still accepts texts, so nothing was sent. Try again."
          : `${recipientName} opted out of text messages, so this text was not sent.`,
      }), { status: 409, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    // Agency and customer personnel can be texted only while they are on a roster; nothing after they are unassigned.
    if (recipientType === "personnel") {
      let offRoster = true;
      try { offRoster = (await noticeBlocked(supabaseClient, [recipientId])).size > 0; } catch (e) { console.error("send-sms roster check failed", (e as Error).message); }
      if (offRoster) {
        return new Response(JSON.stringify({
          error: NOTICE_SKIP, errorCode: "not_on_roster", errorTitle: "Not on a roster",
          errorDescription: `${recipientName} works for an agency or the customer and is not on a roster right now, so this text was not sent.`,
        }), { status: 409, headers: { "Content-Type": "application/json", ...corsHeaders } });
      }
    }

    // Format phone number with country code if missing
    const formattedPhone = cleanPhone.length === 10 ? `+1${cleanPhone}` : `+${cleanPhone}`;

    console.log(`Sending SMS to ${formattedPhone} for ${recipientType}: ${recipientName}`);

    // Create message record
    const { data: message, error: insertError } = await supabaseClient
      .from("messages")
      .insert({
        recipient_type: recipientType,
        recipient_id: recipientId,
        recipient_name: recipientName,
        recipient_phone: recipientPhone,
        content,
        sent_by: user.id,
        status: 'pending'
      })
      .select("id")
      .single();

    if (insertError) {
      console.error("Error creating message record:", insertError);
      throw insertError;
    }

    // Send via Twilio
    const accountSid = Deno.env.get("TWILIO_ACCOUNT_SID");
    const authToken = Deno.env.get("TWILIO_AUTH_TOKEN");
    const twilioPhone = Deno.env.get("TWILIO_PHONE_NUMBER");

    if (!accountSid || !authToken || !twilioPhone) {
      console.error("Twilio credentials not configured");
      await supabaseClient
        .from("messages")
        .update({
          status: 'failed',
          error_message: 'SMS service not configured'
        })
        .eq("id", message.id);

      return new Response(JSON.stringify({ 
        error: "SMS service not configured",
        errorCode: "service_unavailable",
        errorTitle: "SMS Service Unavailable",
        errorDescription: "The SMS service is not configured. Contact support for assistance."
      }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    console.log(`Calling Twilio API from ${twilioPhone} to ${formattedPhone}`);

    const twilioResponse = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          "Authorization": `Basic ${btoa(`${accountSid}:${authToken}`)}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: formattedPhone,
          From: twilioPhone,
          Body: content,
        }),
      }
    );

    const twilioData = await twilioResponse.json();
    console.log("Twilio response:", JSON.stringify(twilioData));

    // Update message status based on Twilio response
    if (twilioResponse.ok) {
      await supabaseClient
        .from("messages")
        .update({
          status: 'sent',
          external_id: twilioData.sid,
          sent_at: new Date().toISOString()
        })
        .eq("id", message.id);

      console.log(`SMS sent successfully. Twilio SID: ${twilioData.sid}`);

      return new Response(JSON.stringify({ 
        success: true, 
        messageId: message.id,
        twilioSid: twilioData.sid 
      }), {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    } else {
      const errorMessage = twilioData.message || twilioData.error_message || 'Failed to send SMS';
      const twilioErrorCode = twilioData.code;
      console.error("Twilio error:", errorMessage, "Code:", twilioErrorCode);

      // Map Twilio error codes to human-readable errors
      let errorCode = "unknown";
      let errorTitle = "Send Failed";
      let errorDescription = errorMessage;
      
      if (twilioErrorCode === 21211 || twilioErrorCode === 21614) {
        errorCode = "invalid_number";
        errorTitle = "Invalid Phone Number";
        errorDescription = "The phone number is not valid or cannot receive SMS.";
      } else if (twilioErrorCode === 21610) {
        errorCode = "blocked";
        errorTitle = "Message Blocked";
        errorDescription = "The recipient has opted out of receiving messages.";
        // The carrier says this number opted out: remember it so nobody texts it again.
        if (recipientType === "applicant") await supabaseClient.from("applicants").update({ sms_opted_out: true }).eq("id", recipientId);
        if (recipientType === "personnel") await supabaseClient.from("personnel").update({ sms_opted_out: true }).eq("id", recipientId);
      } else if (twilioErrorCode === 21408) {
        errorCode = "undeliverable";
        errorTitle = "Number Not Reachable";
        errorDescription = "The number cannot receive SMS at this time.";
      } else if (twilioErrorCode === 14107 || twilioErrorCode === 30006) {
        errorCode = "rate_limit";
        errorTitle = "Too Many Messages";
        errorDescription = "SMS rate limit exceeded. Please wait and try again.";
      }

      await supabaseClient
        .from("messages")
        .update({
          status: 'failed',
          error_message: errorDescription
        })
        .eq("id", message.id);

      return new Response(JSON.stringify({ 
        error: errorMessage,
        errorCode,
        errorTitle,
        errorDescription,
        twilioCode: twilioErrorCode
      }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
  } catch (error: any) {
    console.error("Error in send-sms function:", error);
    return new Response(JSON.stringify({ 
      error: error.message || "Internal server error",
      errorCode: "network_error",
      errorTitle: "Connection Failed",
      errorDescription: "Could not connect to the SMS service. Check your internet connection and try again."
    }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
