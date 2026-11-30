import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { insertPhoneProof, sha256Hex } from '../_shared/applyShortcuts.ts';

// Public: a one-time texted link (hashed, 72h, bound to its posting) yields a fresh verified phone proof.
const schema = z.object({ token: z.string().min(16).max(200), posting_token: z.string().min(16).max(200) });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ valid: false, error: 'Invalid request' }, 400);
    const db = service();
    const posting = await db.from('job_postings').select('id').eq('public_token', parsed.data.posting_token).eq('is_open', true).maybeSingle();
    if (posting.error) throw posting.error;
    if (!posting.data) return json({ valid: false });
    // Single conditional update marks it used, so a link redeems once even under concurrent taps.
    const used = await db.from('apply_link_tokens').update({ used_at: new Date().toISOString() })
      .eq('token_hash', await sha256Hex(parsed.data.token)).eq('job_posting_id', posting.data.id)
      .is('used_at', null).gt('expires_at', new Date().toISOString()).select('phone').maybeSingle();
    if (used.error) throw used.error;
    if (!used.data?.phone) return json({ valid: false });
    const proof_id = await insertPhoneProof(db, used.data.phone, 'sms_link');
    return json({ valid: true, proof_id, phone: used.data.phone });
  } catch (e) {
    console.error('redeem-apply-link failed', (e as { code?: string })?.code ?? (e as Error).message);
    return json({ valid: false, error: 'Unavailable' }, 500);
  }
});
