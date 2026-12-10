// "Invite candidates": texts the people a manager picked for one job posting. Runs only on an explicit staff click.
// The browser sends list keys only; phone numbers, consent, opt-out, do-not-rehire, "already applied" and the
// 7-day re-invite rule are all re-checked here from the same server-side list the screen shows
// (_invite_candidates_core), so a hidden or non-consenting person can never be texted from this function.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { sendText, siteUrl, staffUser } from '../_shared/twilioSend.ts';
import { HIDDEN_LABEL, inviteSource, payText, renderInvite, startText, unknownTags, type InviteLang } from '../_shared/inviteMessage.ts';

const Body = z.object({
  action: z.literal('send'),
  posting_id: z.string().uuid(),
  position_id: z.string().uuid().nullable().optional(),
  keys: z.array(z.string().regex(/^[wa]:[0-9a-f-]{36}$/)).min(1).max(100),
  message_en: z.string().trim().min(1).max(1000),
  message_es: z.string().trim().max(1000).optional(),
}).strict();

type Row = {
  key: string; kind: 'worker' | 'applicant'; personnel_id: string | null; applicant_id: string | null; full_name: string; first_name: string | null;
  phone: string | null; lang: string; on_bench: boolean; has_consent: boolean; hidden_reason: string | null;
};
type Result = { key: string; name: string; status: 'sent' | 'failed' | 'skipped'; language?: InviteLang; error?: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const db = service();
    const user = await staffUser(req, db);
    if (!user) return json({ error: 'Forbidden' }, 403);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const v = parsed.data;
    const bad = [...unknownTags(v.message_en), ...unknownTags(v.message_es ?? '')];
    if (bad.length) return json({ error: `Unknown merge field: ${bad.join(', ')}` }, 400);

    const { data: posting } = await db.from('job_postings').select('id, public_token, is_open').eq('id', v.posting_id).maybeSingle();
    if (!posting?.public_token) return json({ error: 'Posting not found' }, 404);
    if (!posting.is_open) return json({ error: 'This posting is closed. Reopen it before inviting people.' }, 409);
    const { data: meta, error: metaErr } = await db.rpc('invite_posting_meta', { p_posting_id: v.posting_id });
    if (metaErr || !meta) return json({ error: 'Posting not found' }, 404);
    // deno-lint-ignore no-explicit-any
    const positions: any[] = meta.positions ?? [];
    const position = v.position_id ? positions.find((p) => p.id === v.position_id) : positions.length === 1 ? positions[0] : null;
    if (v.position_id && !position) return json({ error: 'Position not found on this posting' }, 400);

    const { data: rows, error } = await db.rpc('_invite_candidates_core', { p_posting_id: v.posting_id, p_position_id: v.position_id ?? null }).in('key', v.keys);
    if (error) throw error;
    const byKey = new Map<string, Row>(((rows ?? []) as Row[]).map((r) => [r.key, r]));

    const site = siteUrl();
    const results: Result[] = [];
    const seen = new Set<string>();
    for (const key of [...new Set(v.keys)]) {
      const r = byKey.get(key);
      if (!r) { results.push({ key, name: '', status: 'skipped', error: 'Not on the candidate list' }); continue; }
      if (r.hidden_reason) { results.push({ key, name: r.full_name, status: 'skipped', error: HIDDEN_LABEL[r.hidden_reason] ?? r.hidden_reason }); continue; }
      if (!r.has_consent) { results.push({ key, name: r.full_name, status: 'skipped', error: 'No text consent' }); continue; }
      if (!r.phone || r.phone.length !== 10 || seen.has(r.phone)) { results.push({ key, name: r.full_name, status: 'skipped', error: 'No valid mobile number' }); continue; }
      seen.add(r.phone);

      const lang: InviteLang = r.lang === 'es' && v.message_es ? 'es' : 'en';
      const source = inviteSource(r.kind, r.on_bench);
      const base = `${site}/apply/${posting.public_token}`;
      let link = `${base}?src=${source}`;
      let inviteId: string | null = null;
      if (r.applicant_id) {
        // Personal link: the application is attributed to this invite and its source when the link is used.
        const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
        const { data: inv, error: invErr } = await db.from('quick_apply_invites').upsert({
          applicant_id: r.applicant_id, job_posting_id: posting.id, token, phone: r.phone, message: lang === 'es' ? v.message_es : v.message_en,
          created_by: user.id, expires_at: new Date(Date.now() + 14 * 86400000).toISOString(), source, sent_at: null, opened_at: null,
        }, { onConflict: 'applicant_id,job_posting_id' }).select('id').single();
        if (!invErr && inv) { inviteId = inv.id; link = `${base}?inv=${token}`; }
        else console.error('[invite-candidates] personal link failed', invErr?.code);
      }
      const text = renderInvite(lang === 'es' ? v.message_es! : v.message_en, {
        first_name: r.first_name ?? '', project: meta.project_name ?? meta.title ?? '', position: position?.label ?? meta.title ?? '',
        pay: payText(position?.pay), start_date: startText(meta.start_at, lang), location: meta.location ?? '', link,
      });
      const sent = await sendText(`+1${r.phone}`, text);
      if (sent.ok && inviteId) await db.from('quick_apply_invites').update({ sent_at: new Date().toISOString() }).eq('id', inviteId);
      if (sent.code === 21610) {
        // The carrier says this number replied STOP: remember it so nobody texts it again.
        if (r.applicant_id) await db.from('applicants').update({ sms_opted_out: true }).eq('id', r.applicant_id);
        if (r.personnel_id) await db.from('personnel').update({ sms_opted_out: true }).eq('id', r.personnel_id);
      }
      const { error: logErr } = await db.from('candidate_invite_log').insert({
        job_posting_id: posting.id, position_id: v.position_id ?? null, kind: r.kind, personnel_id: r.personnel_id, applicant_id: r.applicant_id,
        source, language: lang, status: sent.ok ? 'sent' : 'failed', error: sent.error, quick_invite_id: inviteId, sent_by: user.id,
      });
      if (logErr) console.error('[invite-candidates] log failed', logErr.code);
      if (r.applicant_id) {
        // Contact log: the database fills applications.contacted_at from applicant_messages.
        const { error: msgErr } = await db.from('applicant_messages').insert({
          applicant_id: r.applicant_id, job_posting_id: posting.id, channel: 'sms', body: text,
          status: sent.ok ? 'sent' : 'failed', error: sent.error, twilio_sid: sent.sid, created_by: user.id,
        });
        if (msgErr) console.error('[invite-candidates] contact log failed', msgErr.code);
      }
      results.push({ key, name: r.full_name, status: sent.ok ? 'sent' : 'failed', language: lang, ...(sent.error ? { error: sent.error } : {}) });
      await new Promise((done) => setTimeout(done, 150));
    }
    const count = (s: Result['status']) => results.filter((x) => x.status === s).length;
    await db.from('audit_logs').insert({
      user_id: user.id, user_email: user.email, action_type: 'candidate_invites_sent', resource_type: 'job_posting', resource_id: posting.id, success: true,
      metadata: { requested: v.keys.length, sent: count('sent'), failed: count('failed'), skipped: count('skipped') },
    });
    return json({ sent: count('sent'), failed: count('failed'), skipped: count('skipped'), results });
  } catch (e) {
    console.error('[invite-candidates] failed', (e as { code?: string; message?: string })?.code ?? (e as Error)?.message);
    return json({ error: 'Could not send the invites' }, 500);
  }
});
