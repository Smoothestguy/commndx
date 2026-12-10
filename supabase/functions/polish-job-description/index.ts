// Proposes a cleaned-up English and Spanish version of a staff-written job description.
// It only PROPOSES: nothing is saved here. Staff review, edit and accept the result in the posting wizard.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { GatewayError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.2.1";
import type {} from "../_shared/ai-gateway/models.d.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({ text: z.string().trim().min(10).max(4000) });

const block = {
  type: "object", additionalProperties: false, required: ["bullets", "requirements"],
  properties: {
    bullets: { type: "array", items: { type: "string" } },
    requirements: { type: "array", items: { type: "string" } },
  },
} as const;
const schema = { type: "object", additionalProperties: false, required: ["en", "es"], properties: { en: block, es: block } } as const;

const INSTRUCTIONS = `You clean up job descriptions written quickly by field staff of a disaster-response labor company.
Rewrite the text as short, plain bullet points a worker can read on a phone, in English ("en") and in natural Latin-American Spanish ("es").
Rules:
- Use ONLY facts stated in the text. Never add duties, requirements, pay, benefits, dates, hours or locations that are not there.
- "bullets": what the work is and what it is like (2 to 5 bullets, each under 15 words).
- "requirements": only things the text says a worker must have or be able to do (for example lifting a stated weight, working outdoors). Empty list when the text states none.
- Fix spelling, grammar and run-on sentences. Keep numbers and units exactly as written.
- No marketing language, no emojis, no trailing periods.
- The Spanish version says the same things as the English version, bullet for bullet.`;

const Block = z.object({ bullets: z.array(z.string().trim().min(1).max(200)).min(1).max(8), requirements: z.array(z.string().trim().min(1).max(200)).max(8) });
const Result = z.object({ en: Block, es: Block });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);
    const { data: { user }, error: authErr } = await service.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);
    const { data: roles } = await service.from("user_roles").select("role").eq("user_id", user.id);
    if (!roles?.some((r: { role: string }) => ["admin", "manager"].includes(r.role))) return json({ error: "Forbidden" }, 403);

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

    const stream = await streamResponse({
      model: "openai/gpt-6.1-sol",
      instructions: INSTRUCTIONS,
      input: [{ role: "user", content: `Job description written by staff:\n"""\n${parsed.data.text}\n"""` }],
      text: { format: { type: "json_schema", name: "polished_job_description", schema, strict: true } },
    });
    let out = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") out += event.delta;
    }
    const result = Result.safeParse(JSON.parse(out));
    if (!result.success) return json({ error: "The suggestion came back in an unexpected shape. Try again." }, 502);
    return json({ source: parsed.data.text, ...result.data });
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("[polish-job-description] gateway", e.code, e.httpStatus, JSON.stringify(e.ids ?? {}));
      const status = e.httpStatus === 402 ? 402 : e.httpStatus === 429 ? 429 : 502;
      const message = status === 402 ? "AI credits are used up. Add credits to keep using Polish description."
        : status === 429 ? "Too many requests right now. Try again in a minute." : "The suggestion could not be created. Try again.";
      return json({ error: message }, status);
    }
    console.error("[polish-job-description]", e instanceof Error ? e.message : String(e));
    return json({ error: "The suggestion could not be created. Try again." }, 500);
  }
});
