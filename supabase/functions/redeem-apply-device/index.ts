import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { insertPhoneProof, maskPhone, normPhone, sha256Hex } from '../_shared/applyShortcuts.ts';

// Public: a remembered-device token (stored hashed) yields only a fresh verified phone proof plus a greeting.
const schema = z.object({ token: z.string().min(16).max(200), posting_token: z.string().min(16).max(200) });
const invalid = () => json({ valid: false });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ valid: false, error: 'Invalid request' }, 400);
    const db = service();
    const posting = await db.from('job_postings').select('id').eq('public_token', parsed.data.posting_token).eq('is_open', true).maybeSingle();
    if (posting.error) throw posting.error;
    if (!posting.data) return invalid();
    const hash = await sha256Hex(parsed.data.token);
    const row = await db.from('applicant_device_tokens').select('id, applicant_id, expires_at, revoked_at').eq('token_hash', hash).maybeSingle();
    if (row.error) throw row.error;
    const t = row.data;
    if (!t || t.revoked_at || new Date(t.expires_at).getTime() <= Date.now()) return invalid();
    const a = await db.from('applicants').select('first_name, last_name, phone, status, merged_into_id').eq('id', t.applicant_id).maybeSingle();
    if (a.error) throw a.error;
    const phone = normPhone(a.data?.phone);
    if (!a.data || a.data.merged_into_id || String(a.data.status) === 'archived' || !phone) return invalid();
    const upd = await db.from('applicant_device_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', t.id);
    if (upd.error) throw upd.error;
    const proof_id = await insertPhoneProof(db, phone, 'device');
    return json({ valid: true, proof_id, phone, first_name: a.data.first_name, last_initial: (a.data.last_name || '').trim().charAt(0).toUpperCase(), masked_phone: maskPhone(phone) });
  } catch (e) {
    console.error('redeem-apply-device failed', (e as { code?: string })?.code ?? (e as Error).message);
    return json({ valid: false, error: 'Unavailable' }, 500);
  }
});
