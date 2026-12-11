// Public: Spanish for the staff-written text of one open job (title, position names, description lines,
// requirements, custom questions). Each sentence is translated once and stored, so every later visitor gets the
// same wording instantly and without a model call. The apply page falls back to English for anything missing.
// Bounds: the link must be an open posting, a request holds at most 80 short strings, and each posting has a
// lifetime budget of new characters, so the public page cannot be used as a free translator.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { GatewayError, streamResponse } from 'npm:@lovable.dev/ai-gateway@0.2.1';
import type {} from '../_shared/ai-gateway/models.d.ts';
import { service, json } from '../_shared/signinJobs.ts';
import { sha256Hex } from '../_shared/applyShortcuts.ts';

const MAX_STRINGS = 80, MAX_LEN = 400;
const POSTING_BUDGET_CHARS = 20000;
const Body = z.object({ posting_token: z.string().min(16).max(200), texts: z.array(z.string().max(MAX_LEN)).max(MAX_STRINGS) }).strict();

const schema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'es'], properties: { i: { type: 'integer' }, es: { type: 'string' } } } } },
} as const;
const Result = z.object({ items: z.array(z.object({ i: z.number().int(), es: z.string().max(MAX_LEN * 2) })) });

const INSTRUCTIONS = `You translate short job-posting texts from English to natural Latin-American Spanish for field workers of a disaster-response labor company.
Rules:
- Translate each numbered item on its own and return it under the same number "i".
- Say exactly what the English says. Never add, drop or soften facts.
- Keep numbers, units, dates, times, pay amounts, place names, company names and product names exactly as written.
- Job titles and trades use the words workers use (for example "General Labor" = "Trabajo general", "Forklift Operator" = "Operador de montacargas").
- Informal "tú", plain words, no marketing language, no emojis. Keep the same capitalization style and punctuation.
- If an item is already Spanish, a name, or cannot be translated, return it unchanged.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const db = service();
    const posting = await db.from('job_postings').select('id').eq('public_token', parsed.data.posting_token).eq('is_open', true).maybeSingle();
    if (posting.error) throw posting.error;
    if (!posting.data) return json({ error: 'Posting unavailable' }, 403);

    const texts = [...new Set(parsed.data.texts.map((t) => t.trim()).filter((t) => t.length > 1 && /[A-Za-z]{2}/.test(t)))];
    const out: Record<string, string> = {};
    if (!texts.length) return json({ translations: out });
    const hashes = await Promise.all(texts.map((t) => sha256Hex(t)));
    const known = await db.from('public_text_translations').select('source_hash, translated').eq('lang', 'es').in('source_hash', hashes);
    if (known.error) throw known.error;
    const byHash = new Map((known.data ?? []).map((r: { source_hash: string; translated: string }) => [r.source_hash, r.translated]));
    const missing: { text: string; hash: string }[] = [];
    texts.forEach((t, n) => { const hit = byHash.get(hashes[n]); if (hit) out[t] = hit; else missing.push({ text: t, hash: hashes[n] }); });
    if (!missing.length) return json({ translations: out });

    // Lifetime budget per posting: what real job text needs many times over, and a hard stop for anything else.
    const used = await db.from('public_text_translations').select('source').eq('job_posting_id', posting.data.id);
    if (used.error) throw used.error;
    const spent = (used.data ?? []).reduce((n: number, r: { source: string }) => n + r.source.length, 0);
    const need = missing.reduce((n, m) => n + m.text.length, 0);
    if (spent + need > POSTING_BUDGET_CHARS) return json({ translations: out, partial: true });

    const stream = await streamResponse({
      model: 'openai/gpt-6.1-sol',
      instructions: INSTRUCTIONS,
      input: [{ role: 'user', content: missing.map((m, i) => `${i}. ${m.text}`).join('\n') }],
      text: { format: { type: 'json_schema', name: 'spanish_job_text', schema, strict: true } },
    });
    let raw = '';
    for await (const event of stream) { if (event.type === 'response.output_text.delta') raw += event.delta; }
    const result = Result.safeParse(JSON.parse(raw));
    if (!result.success) return json({ translations: out, partial: true });
    const rows: { source_hash: string; lang: string; source: string; translated: string; job_posting_id: string }[] = [];
    for (const item of result.data.items) {
      const m = missing[item.i], es = item.es.trim();
      if (!m || !es) continue;
      out[m.text] = es;
      rows.push({ source_hash: m.hash, lang: 'es', source: m.text, translated: es, job_posting_id: posting.data.id });
    }
    if (rows.length) {
      const saved = await db.from('public_text_translations').upsert(rows, { onConflict: 'source_hash,lang', ignoreDuplicates: true });
      if (saved.error) console.error('[apply-translate] store failed', saved.error.code);
    }
    return json({ translations: out, partial: rows.length < missing.length });
  } catch (e) {
    if (e instanceof GatewayError) console.error('[apply-translate] gateway', e.code, e.httpStatus, JSON.stringify(e.ids ?? {}));
    else console.error('[apply-translate] failed', (e as { code?: string })?.code ?? (e as Error).message);
    // The page keeps the English text; nothing is shown as an error to the applicant.
    return json({ translations: {}, partial: true });
  }
});
