import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildMetadata, previewFor, storeMedia, type MediaItem } from "../_shared/smsMedia.ts";
import { availabilityConfirmation, parseAvailabilityReply } from "../_shared/availabilityReply.ts";
import { CONSENT_CONFIRMATION, isOptInReply, isStopReply } from "../_shared/consentReply.ts";
import { decideJobsReply, isJobsKeyword, LINK_TTL_HOURS, MAX_JOBS_IN_REPLY, randomToken, safeEqual, sha256Hex, twilioSignature, twiml } from "../_shared/applyShortcuts.ts";
import { recruitingGate } from "../_shared/recruitingGate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Extract last 10 digits for flexible matching
function getPhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.slice(-10);
}

interface PossibleSender {
  type: "personnel" | "customer" | "applicant";
  id: string;
  name: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  let jobsReply: string | null = null;
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Parse Twilio webhook payload (form-encoded)
    const formData = await req.formData();
    // Only Twilio may deliver incoming texts. A request without Twilio's signature is refused and nothing is
    // stored, so nobody can plant a fake message in a conversation. Staff get one alert (at most every 6 hours)
    // so a signing problem with real texts is noticed right away.
    if (!(await isSignedTwilioRequest(req, formData))) {
      console.warn("Incoming text refused: missing or invalid Twilio signature");
      try {
        const since = new Date(Date.now() - 6 * 3600_000).toISOString();
        const { data: seen } = await supabase.from("admin_notifications").select("id").eq("group_key", "unsigned_inbound_sms").gte("created_at", since).limit(1);
        if (!seen?.length) {
          const { data: admins } = await supabase.from("user_roles").select("user_id").eq("role", "admin");
          const rows = [...new Set((admins ?? []).map((a: { user_id: string }) => a.user_id))].map((user_id) => ({
            user_id, notification_type: "general", priority: "high", group_key: "unsigned_inbound_sms",
            title: "An incoming text was refused",
            message: "A text message arrived without Twilio's security signature and was not saved. If real replies are missing, the texting setup needs a check.",
            link_url: "/messages",
          }));
          if (rows.length) await supabase.from("admin_notifications").insert(rows);
        }
      } catch (e) { console.error("Unsigned text alert failed", (e as Error).message); }
      return new Response(twiml(null), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/xml" } });
    }
    const from = formData.get("From") as string;
    const body = ((formData.get("Body") as string) || "").trim();
    const messageSid = (formData.get("MessageSid") as string) || (formData.get("SmsMessageSid") as string) || "";
    const numMedia = Math.min(parseInt((formData.get("NumMedia") as string) || "0", 10) || 0, 10);
    const mediaItems: MediaItem[] = [];
    for (let i = 0; i < numMedia; i++) {
      const url = formData.get(`MediaUrl${i}`) as string;
      if (url) mediaItems.push({ url, contentType: (formData.get(`MediaContentType${i}`) as string) || "" });
    }
    const preview = previewFor(body, mediaItems);

    console.log(`Incoming SMS ${messageSid} from ${from}: ${body.length} chars, ${mediaItems.length} media`);

    if (!from || (!body && numMedia === 0)) {
      console.error("Missing required fields: From or Body");
      return new Response(
        twiml(jobsReply),
        { headers: { ...corsHeaders, "Content-Type": "application/xml" } }
      );
    }

    const phoneDigits = getPhoneDigits(from);

    // JOBS keyword: exact match only, signed Twilio requests only (the reply carries personal links).
    // The message itself still flows through normal conversation logging below.
    if (isJobsKeyword(body)) {
      try {
        jobsReply = await buildJobsReply(req, formData, supabase, phoneDigits, body);
      } catch (e) {
        console.error("JOBS reply failed", (e as Error).message);
      }
    }
    // Availability check-in answer (1/2/3): exact match only, signed Twilio requests only, and only for
    // someone we asked in the last 14 days (the database enforces that). The message still flows through
    // normal conversation logging below.
    const availability = jobsReply ? null : parseAvailabilityReply(body);
    if (availability && phoneDigits.length === 10) {
      try {
        if (await isSignedTwilioRequest(req, formData)) {
          const { data: updated, error: availErr } = await supabase.rpc("record_availability_reply", { p_phone: phoneDigits, p_choice: availability.choice });
          if (availErr) throw availErr;
          if ((updated ?? 0) > 0) jobsReply = availabilityConfirmation(availability);
        } else console.warn("Availability reply: unsigned request ignored");
      } catch (e) {
        console.error("Availability reply failed", (e as Error).message);
      }
    }
    // Text consent: an exact YES from a worker staff asked in the last 14 days records consent; an exact
    // STOP remembers the opt-out. Signed Twilio requests only. The message still flows through normal logging.
    if (phoneDigits.length === 10 && (isOptInReply(body) || isStopReply(body))) {
      try {
        if (await isSignedTwilioRequest(req, formData)) {
          if (isStopReply(body)) {
            const { error: stopErr } = await supabase.rpc("record_sms_stop", { p_phone: phoneDigits });
            if (stopErr) throw stopErr;
          } else {
            const { data: opted, error: optErr } = await supabase.rpc("record_sms_optin_reply", { p_phone: phoneDigits });
            if (optErr) throw optErr;
            if ((opted ?? 0) > 0 && !jobsReply) jobsReply = CONSENT_CONFIRMATION;
          }
        } else console.warn("Consent reply: unsigned request ignored");
      } catch (e) {
        console.error("Consent reply failed", (e as Error).message);
      }
    }
    console.log(`Looking for phone digits: ${phoneDigits}`);

    // Find ALL personnel with this phone number
    const { data: allPersonnel } = await supabase
      .from("personnel")
      .select("id, first_name, last_name, phone")
      .not("phone", "is", null);

    const personnelMatches = allPersonnel?.filter(p => 
      p.phone && getPhoneDigits(p.phone) === phoneDigits
    ) || [];

    console.log(`Found ${personnelMatches.length} personnel matches`);

    // Find ALL customers with this phone number
    const { data: allCustomers } = await supabase
      .from("customers")
      .select("id, name, phone")
      .not("phone", "is", null);

    const customerMatches = allCustomers?.filter(c => 
      c.phone && getPhoneDigits(c.phone) === phoneDigits
    ) || [];

    console.log(`Found ${customerMatches.length} customer matches`);

    // Find ALL applicants with this phone number
    const { data: allApplicants } = await supabase
      .from("applicants")
      .select("id, first_name, last_name, phone")
      .not("phone", "is", null);

    const applicantMatches = allApplicants?.filter(a => 
      a.phone && getPhoneDigits(a.phone) === phoneDigits
    ) || [];

    console.log(`Found ${applicantMatches.length} applicant matches`);

    // Build list of possible senders
    const possibleSenders: PossibleSender[] = [
      ...personnelMatches.map(p => ({ 
        type: "personnel" as const, 
        id: p.id, 
        name: `${p.first_name} ${p.last_name}` 
      })),
      ...customerMatches.map(c => ({ 
        type: "customer" as const, 
        id: c.id, 
        name: c.name 
      })),
      ...applicantMatches.map(a => ({ 
        type: "applicant" as const, 
        id: a.id, 
        name: `${a.first_name} ${a.last_name}` 
      }))
    ];

    if (possibleSenders.length === 0) {
      console.warn(`Unknown sender phone: ${phoneDigits}. No conversation to store it in.`);
      // The company number is the public contact line, so a question from someone not on file must not be lost:
      // office staff get a notification with the number and the text (keyword replies like JOBS are skipped).
      if (!jobsReply && body && phoneDigits.length === 10) {
        try {
          const { data: staff } = await supabase.from("user_roles").select("user_id").in("role", ["admin", "manager"]);
          const shown = `(${phoneDigits.slice(0, 3)}) ${phoneDigits.slice(3, 6)}-${phoneDigits.slice(6)}`;
          const rows = [...new Set((staff ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({
            user_id, notification_type: "general", priority: "normal", group_key: `unknown_sms_${phoneDigits}`,
            title: `Text from ${shown} (not on file)`, message: body.slice(0, 500), link_url: "/messages",
            metadata: { kind: "unknown_inbound_sms", phone: phoneDigits, message_sid: messageSid },
          }));
          if (rows.length) await supabase.from("admin_notifications").insert(rows);
        } catch (e) { console.error("Unknown sender alert failed", (e as Error).message); }
      }
      return new Response(
        twiml(jobsReply),
        { headers: { ...corsHeaders, "Content-Type": "application/xml" } }
      );
    }

    // Find the most recent conversation with ANY of these people
    let conversationId: string | null = null;
    let senderType: string | null = null;
    let senderId: string | null = null;
    let senderName: string | null = null;

    for (const sender of possibleSenders) {
      const { data: existingConv } = await supabase
        .from("conversations")
        .select("id, last_message_at")
        .or(`and(participant_1_type.eq.${sender.type},participant_1_id.eq.${sender.id}),and(participant_2_type.eq.${sender.type},participant_2_id.eq.${sender.id})`)
        .order("last_message_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingConv) {
        conversationId = existingConv.id;
        senderType = sender.type;
        senderId = sender.id;
        senderName = sender.name;
        console.log(`Found existing conversation ${conversationId} for ${senderName}`);
        break;
      }
    }

    // If no existing conversation found, use first match and create new
    if (!conversationId) {
      const firstMatch = possibleSenders[0];
      senderType = firstMatch.type;
      senderId = firstMatch.id;
      senderName = firstMatch.name;

      console.log(`No existing conversation. Creating new for ${senderName}`);

      // Route new inbound-only conversations to admin/manager inboxes.
      // Existing conversations still preserve the original assigned user.
      const { data: adminRoles, error: adminRolesError } = await supabase
        .from("user_roles")
        .select("user_id, role, created_at")
        .in("role", ["admin", "manager"])
        .order("created_at", { ascending: true });

      if (adminRolesError) {
        console.error("Error finding admin/manager users:", adminRolesError);
      }

      const adminUserIds = Array.from(new Set((adminRoles || []).map((role) => role.user_id).filter(Boolean)));
      let internalUsers: { id: string }[] = [];

      if (adminUserIds.length > 0) {
        const { data: adminProfiles, error: adminProfilesError } = await supabase
          .from("profiles")
          .select("id")
          .in("id", adminUserIds);

        if (adminProfilesError) {
          console.error("Error finding admin/manager profiles:", adminProfilesError);
        }

        internalUsers = adminUserIds
          .map((id) => adminProfiles?.find((profile) => profile.id === id))
          .filter((profile): profile is { id: string } => Boolean(profile));
      }

      if (internalUsers.length === 0) {
        const { data: fallbackUser } = await supabase
          .from("profiles")
          .select("id")
          .limit(1)
          .maybeSingle();

        if (fallbackUser) {
          internalUsers = [fallbackUser];
        }
      }

      const primaryUser = internalUsers[0];

      if (!primaryUser) {
        console.error("No user found to create conversation");
        return new Response(
          twiml(jobsReply),
          { headers: { ...corsHeaders, "Content-Type": "application/xml" } }
        );
      }

      // Create the conversation
      const { data: newConversation, error: convError } = await supabase
        .from("conversations")
        .insert({
          participant_1_type: "user",
          participant_1_id: primaryUser.id,
          participant_2_type: senderType,
          participant_2_id: senderId,
          last_message_at: new Date().toISOString(),
          last_message_preview: preview,
        })
        .select()
        .single();

      if (convError || !newConversation) {
        console.error("Error creating conversation:", convError);
        return new Response(
          twiml(jobsReply),
          { headers: { ...corsHeaders, "Content-Type": "application/xml" } }
        );
      }

      conversationId = newConversation.id;
      console.log(`Created new conversation: ${conversationId}`);

      // Create participant records
      await supabase.from("conversation_participants").insert([
        ...internalUsers.map((user) => ({
          conversation_id: conversationId,
          participant_type: "user",
          participant_id: user.id,
          unread_count: 1,
        })),
        {
          conversation_id: conversationId,
          participant_type: senderType,
          participant_id: senderId,
          unread_count: 0,
        },
      ]);
    }

    const stored = mediaItems.length
      ? await storeMedia(supabase, conversationId!, messageSid, mediaItems)
      : { media: [], media_errors: [] };
    if (stored.media_errors.length) console.error("Media download failures:", JSON.stringify(stored.media_errors));

    // Insert the message into conversation_messages
    const { error: msgError } = await supabase
      .from("conversation_messages")
      .insert({
        conversation_id: conversationId,
        sender_type: senderType,
        sender_id: senderId,
        content: body || "",
        message_type: "sms",
        metadata: buildMetadata(messageSid, stored),
      });

    if (msgError) {
      console.error("Error inserting message:", msgError);
    } else {
      console.log(`Message inserted into conversation ${conversationId}`);
    }

    // Update conversation metadata
    await supabase
      .from("conversations")
      .update({
        last_message_at: new Date().toISOString(),
        last_message_preview: preview,
      })
      .eq("id", conversationId);

    // Increment unread count for other participants
    const { error: rpcError } = await supabase.rpc("increment_unread_count", {
      p_conversation_id: conversationId,
      p_exclude_type: senderType,
      p_exclude_id: senderId,
    });

    if (rpcError) {
      console.error("Error incrementing unread count:", rpcError);
    }

    // Return empty TwiML response (no auto-reply)
    return new Response(
      twiml(jobsReply),
      { headers: { ...corsHeaders, "Content-Type": "application/xml" } }
    );
  } catch (error) {
    console.error("Twilio webhook error:", error);
    
    return new Response(
      twiml(jobsReply),
      { headers: { ...corsHeaders, "Content-Type": "application/xml" } }
    );
  }
});


// deno-lint-ignore no-explicit-any
async function buildJobsReply(req: Request, formData: FormData, supabase: any, phone: string, body: string): Promise<string | null> {
  if (phone.length !== 10 || !(await isSignedTwilioRequest(req, formData))) { console.warn("JOBS: unsigned or invalid request ignored"); return null; }

  const { data: opted, error: optErr } = await supabase.from("applicants").select("id, phone").eq("sms_opted_out", true).ilike("phone", `%${phone.slice(-4)}`);
  if (optErr) throw optErr; // fail closed: no reply when opt-out status is unknown
  const optedOut = (opted || []).some((a: { phone: string | null }) => getPhoneDigits(a.phone || "") === phone);
  if (optedOut) return decideJobsReply({ body, optedOut: true, links: [] }).reply;
  // Job links go only to our contract labor and applicants: agency or customer personnel and office staff get no reply.
  if ((await recruitingGate(supabase, { phones: [phone] })).phone(phone)) { console.warn("JOBS: not sent to agency, customer or office staff"); return null; }

  const { data: postings, error } = await supabase.from("job_postings")
    .select("id, public_token, created_at, project_task_orders(title)")
    .eq("is_open", true).not("public_token", "is", null)
    .order("created_at", { ascending: false }).limit(MAX_JOBS_IN_REPLY);
  if (error) throw error;
  const site = (Deno.env.get("SITE_URL") || "https://fairfieldrg.com").replace(/\/$/, "");
  const links: { title: string; url: string }[] = [];
  for (const p of postings || []) {
    const raw = randomToken(16);
    const ins = await supabase.from("apply_link_tokens").insert({
      token_hash: await sha256Hex(raw), phone, job_posting_id: p.id,
      expires_at: new Date(Date.now() + LINK_TTL_HOURS * 3600_000).toISOString(),
    });
    if (ins.error) throw ins.error;
    links.push({ title: (p.project_task_orders?.title || "Open position").slice(0, 60), url: `${site}/apply/${p.public_token}?t=${raw}&src=jobs_text` });
  }
  return decideJobsReply({ body, optedOut: false, links }).reply;
}

/** True only when the request carries a valid Twilio signature for this endpoint. */
async function isSignedTwilioRequest(req: Request, formData: FormData): Promise<boolean> {
  const authToken = Deno.env.get("TWILIO_AUTH_TOKEN");
  const given = req.headers.get("x-twilio-signature") || "";
  if (!authToken || !given) return false;
  const params: Record<string, string> = {};
  formData.forEach((v, k) => { if (typeof v === "string") params[k] = v; });
  const u = new URL(req.url);
  const candidates = [`${Deno.env.get("SUPABASE_URL")}/functions/v1/twilio-webhook${u.search}`, `https://${u.host}${u.pathname}${u.search}`];
  for (const url of candidates) if (safeEqual(await twilioSignature(authToken, url, params), given)) return true;
  return false;
}
