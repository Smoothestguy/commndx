import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { isNoEmail } from "../_shared/noEmail.ts";
import { clientIp, lookupWait, staffExempt, waitMinutes } from "../_shared/attemptLimits.ts";

// Public endpoint: without a verified (unconsumed) apply-code proof for the same contact it always answers { found: false }
// (the same for everyone) and is limited per network address and device.
const BodySchema = z.object({
  email: z.string().trim().max(255).optional(),
  phone: z.string().trim().max(32).optional(),
  proof_id: z.string().uuid().optional(),
  // Open posting the person is applying to: decides whether its form requires the photo.
  posting_token: z.string().min(16).max(200).optional(),
  // Random id this browser keeps; unverified checks are limited per network address and per device.
  device: z.string().regex(/^[A-Za-z0-9_-]{16,100}$/).optional(),
});

interface ApplicantData {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string;
  address: string | null;
  city: string | null;
  state: string | null;
  home_zip: string | null;
  photo_url: string | null;
  consent_language?: string | null;
}

// deno-lint-ignore no-explicit-any
async function profileGaps(db: any, type: "applicant" | "personnel", id: string, postingToken?: string) {
  try {
    let postingId: string | null = null;
    if (postingToken) postingId = (await db.from("job_postings").select("id").eq("public_token", postingToken).maybeSingle()).data?.id ?? null;
    const { data, error } = await db.rpc("_profile_gaps_core", { p_type: type, p_id: id, p_posting_id: postingId });
    if (error) throw error;
    return ((data ?? []) as { gap: string; level: string; reason: string; ord: number }[])
      .sort((a, b) => a.ord - b.ord).map(({ gap, level }) => ({ gap, level }));
  } catch (e) {
    console.error("[lookup-applicant] gaps skipped", (e as { code?: string })?.code);
    return [];
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return new Response(JSON.stringify({ found: false, error: parsed.error.flatten().fieldErrors }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { email, phone, proof_id, posting_token, device } = parsed.data;

    // Validate input
    if (!email && !phone) {
      return new Response(
        JSON.stringify({ found: false, error: "Email or phone required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create Supabase client with service role (bypasses RLS)
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Profile data only with a valid proof for the looked-up contact; check is read-only (submit consumes it).
    let verified = false;
    if (proof_id) {
      const { data: ok, error: proofErr } = await supabase.rpc("check_contact_proof", {
        p_proof: proof_id,
        p_type: email ? "email" : "phone",
        p_contact: email ? email : phone!,
        p_purpose: "apply",
      });
      verified = !proofErr && ok === true;
    }
    // A check without a valid code proof only says whether the contact is known, so it is limited per network
    // address and per device per hour. Verified checks and signed-in office staff are not counted.
    if (!verified && !(await staffExempt(req))) {
      const ip = clientIp(req);
      const wait = await lookupWait(supabase, [...(ip ? [`ip:${ip}`] : []), ...(device ? [`dev:${device}`] : [])], ip);
      if (wait > 0) return new Response(JSON.stringify({ found: false, limited: true, minutes: waitMinutes(wait) }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Without a valid proof the answer is the same for everyone, so it cannot reveal whether a contact is on file.
    if (!verified) return new Response(JSON.stringify({ found: false }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

    // Build query - prioritize email lookup
    let query = supabase
      .from("applicants")
      .select("id, first_name, last_name, phone, email, address, city, state, home_zip, photo_url, consent_language")
      .is("merged_into_id", null)
      .order("created_at", { ascending: false })
      .limit(1);

    if (email) {
      query = query.eq("email", email.toLowerCase().trim());
    } else if (phone) {
      // Normalize phone to 10 digits for comparison
      const normalizedPhone = phone.replace(/\D/g, "").slice(-10);
      query = query.eq("phone", normalizedPhone);
    }

    const { data: applicants, error } = await query;

    if (error) {
      console.error("[lookup-applicant] Database error:", error);
      return new Response(
        JSON.stringify({ found: false, error: "Database error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!applicants || applicants.length === 0) {
      // Personnel-only match (phone proof required): basic contact profile, no previous answers.
      if (verified && phone && !email) {
        const { data: ppl } = await supabase.from("personnel")
          .select("id, first_name, last_name, email, phone, zip, photo_url")
          .eq("phone", phone.replace(/\D/g, "").slice(-10)).is("deleted_at", null)
          .order("created_at", { ascending: false }).limit(1);
        const p = ppl?.[0];
        if (p) {
          const gaps = await profileGaps(supabase, "personnel", p.id, posting_token);
          return new Response(JSON.stringify({ found: true, gaps, applicant: { id: null, first_name: p.first_name, last_name: p.last_name, email: p.email ?? "", phone: p.phone, address: null, city: null, state: null, home_zip: p.zip ?? null, photo_url: p.photo_url ?? null }, previousAnswers: null, previousFields: [], previousSmsConsent: false }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
      }
      return new Response(
        JSON.stringify({ found: false }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const applicant: ApplicantData = applicants[0];

    // Fetch the most recent application's answers for this applicant
    // Also fetch the form template fields so we can do smart matching by label
    const { data: applications, error: appError } = await supabase
      .from("applications")
      .select(`
        answers, 
        sms_consent,
        job_postings!inner (
          form_template_id,
          application_form_templates!inner (
            fields
          )
        )
      `)
      .eq("applicant_id", applicant.id)
      .order("created_at", { ascending: false })
      .limit(1);

    let previousAnswers: Record<string, any> | null = null;
    let previousSmsConsent = false;
    let previousFields: Array<{ id: string; label: string; type: string; options?: string[] }> = [];
    
    if (!appError && applications && applications.length > 0) {
      previousAnswers = applications[0].answers as Record<string, any> | null;
      previousSmsConsent = applications[0].sms_consent || false;
      
      // Extract the form template fields from the nested join
      const jobPosting = applications[0].job_postings as any;
      if (jobPosting?.application_form_templates?.fields) {
        const fields = jobPosting.application_form_templates.fields as any[];
        previousFields = fields.map((f: any) => ({
          id: f.id,
          label: f.label,
          type: f.type,
          options: f.options,
        }));
      }
    }

    console.log(`[lookup-applicant] Verified lookup for applicant ${applicant.id}, has previous answers: ${!!previousAnswers}, fields: ${previousFields.length}`);

    return new Response(
      JSON.stringify({ 
        found: true, 
        applicant: {
          id: applicant.id,
          first_name: applicant.first_name,
          last_name: applicant.last_name,
          phone: applicant.phone,
          email: isNoEmail(applicant.email) ? "" : applicant.email,
          address: applicant.address,
          city: applicant.city,
          state: applicant.state,
          home_zip: applicant.home_zip,
          photo_url: applicant.photo_url,
        },
        previousAnswers,
        previousFields,
        previousSmsConsent,
        // The language this person last used with us; the page adopts it unless they chose one on this device.
        language: applicant.consent_language === 'es' ? 'es' : applicant.consent_language === 'en' ? 'en' : null,
        // What this person's profile is still missing (profile_gaps); shown as "Finish your profile".
        gaps: await profileGaps(supabase, "applicant", applicant.id, posting_token),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[lookup-applicant] Error:", err);
    return new Response(
      JSON.stringify({ found: false, error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
