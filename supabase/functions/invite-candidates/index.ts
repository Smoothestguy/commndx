// "Invite candidates": texts the people a manager picked for one job posting. Runs only on an explicit staff click.
// The browser sends list keys only. Every person is re-read here from the same server-side list the screen shows
// (do-not-rehire, opt-out, consent, already applied, 7-day rule), gets their own text rendered from their own row and
// their own freshly minted personal link, and one individual SMS. Nothing is ever sent as a group message.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { sendText, siteUrl, staffUser } from '../_shared/twilioSend.ts';
import { sha256Hex } from '../_shared/applyShortcuts.ts';
import { HIDDEN_LABEL, LINK_PLACEHOLDER_CODE, inviteSource, newInviteCode, shortLink, unknownTags } from '../_shared/inviteMessage.ts';
import { bindingProblem, buildInviteText, langFor, type LinkRow, type PostingMeta, type SendRow, type Templates } from '../_shared/inviteRender.ts';
import { NOT_RECRUITABLE, recruitingGate } from '../_shared/recruitingGate.ts';

const Key = z.string().regex(/^[wa]:[0-9a-f-]{36}$/);
const Common = { posting_id: z.string().uuid(), position_id: z.string().uuid().nullable().optional(), message_en: z.string().trim().min(1).max(1000), message_es: z.string().trim().max(1000).optional() };
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send'), ...Common, keys: z.array(Key).min(1).max(100), batch_id: z.string().uuid(), dry_run: z.boolean().optional() }).strict(),
  z.object({ action: z.literal('preview'), ...Common, keys: z.array(Key).max(1000), sample_key: Key.nullable().optional() }).strict(),
]);

type Result = { key: string; name: string; status: 'sent' | 'failed' | 'skipped'; language?: 'en' | 'es'; error?: string };
const SAMPLE: SendRow = {
  key: 'sample', kind: 'worker', personnel_id: null, applicant_id: null, full_name: 'Alex Sample', first_name: 'Alex', phone: null, lang: 'en',
  on_bench: false, miles: null, has_consent: true, hidden_reason: null, msg_position_id: null, msg_position_label: null, msg_pay: null,
};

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
    const templates: Templates = { en: v.message_en, es: v.message_es };

    const { data: posting } = await db.from('job_postings').select('id, public_token, is_open').eq('id', v.posting_id).maybeSingle();
    if (!posting?.public_token) return json({ error: 'Posting not found' }, 404);
    const { data: meta, error: metaErr } = await db.rpc('invite_posting_meta', { p_posting_id: v.posting_id });
    if (metaErr || !meta) return json({ error: 'Posting not found' }, 404);
    // deno-lint-ignore no-explicit-any
    const positions: any[] = meta.positions ?? [];
    if (v.position_id && !positions.some((p) => p.id === v.position_id)) return json({ error: 'Position not found on this posting' }, 400);
    const site = siteUrl();

    const loadRows = async (keys: string[]) => {
      const { data, error } = await db.rpc('_invite_send_rows', { p_posting_id: v.posting_id, p_position_id: v.position_id ?? null, p_keys: keys });
      if (error) throw error;
      return (data ?? []) as SendRow[];
    };
    const sendable = (r: SendRow) => !r.hidden_reason && r.has_consent && !!r.phone && r.phone.length === 10;

    if (v.action === 'preview') {
      // Same renderer as the sender, with a stand-in link of the real length. No link is minted, nothing is sent.
      const rows = (v.keys.length ? await loadRows([...new Set(v.keys)]) : []).filter(sendable);
      const placeholder = shortLink(site, LINK_PLACEHOLDER_CODE);
      const built = rows.map((r) => ({ r, b: buildInviteText(r, meta as PostingMeta, templates, placeholder) }));
      const pick = (x?: { r: SendRow; b: ReturnType<typeof buildInviteText> }) => (x ? { name: x.r.full_name, language: x.b.lang, text: x.b.text, chars: x.b.chars, segments: x.b.segments, unicode: x.b.unicode } : null);
      const generic = (lang: 'en' | 'es') => pick({ r: { ...SAMPLE, lang }, b: buildInviteText({ ...SAMPLE, lang, msg_position_label: positions.length === 1 ? positions[0].label : null, msg_pay: positions.length === 1 ? positions[0].pay : null }, meta as PostingMeta, templates, placeholder) });
      const longest = built.reduce<typeof built[number] | undefined>((m, x) => (!m || x.b.segments > m.b.segments || (x.b.segments === m.b.segments && x.b.chars > m.b.chars) ? x : m), undefined);
      return json({
        count: built.length,
        en: built.filter((x) => x.b.lang === 'en').length,
        es: built.filter((x) => x.b.lang === 'es').length,
        over_one: built.filter((x) => x.b.segments > 1).length,
        max_segments: longest?.b.segments ?? 0,
        total_segments: built.reduce((n, x) => n + x.b.segments, 0),
        sample: pick(built.find((x) => x.r.key === v.sample_key) ?? built[0]) ?? generic('en'),
        sample_en: pick(built.find((x) => x.b.lang === 'en')) ?? generic('en'),
        sample_es: (v.message_es ?? '').trim() ? pick(built.find((x) => x.b.lang === 'es')) ?? generic('es') : null,
        longest: longest && longest.b.segments > 1 ? pick(longest) : null,
      });
    }

    if (!posting.is_open) return json({ error: 'This posting is closed. Reopen it before inviting people.' }, 409);
    const dry = v.dry_run === true;
    if (dry) {
      // Rehearsal for checking the pipeline: admins only, the SMS sender is replaced by a stub, nothing is logged as contact.
      const { data: roles } = await db.from('user_roles').select('role').eq('user_id', user.id);
      if (!roles?.some((r: { role: string }) => r.role === 'admin')) return json({ error: 'Forbidden' }, 403);
    }
    const byKey = new Map<string, SendRow>((await loadRows([...new Set(v.keys)])).map((r) => [r.key, r]));
    const results: Result[] = [];
    const rehearsal: { key: string; first_name: string | null; language: string; text: string; chars: number; segments: number }[] = [];
    // Only our contract labor and applicants get recruiting texts: never agency or customer personnel or office staff.
    const gate = await recruitingGate(db, { phones: [...byKey.values()].map((r) => r.phone), personnelIds: [...byKey.values()].map((r) => r.personnel_id), applicantIds: [...byKey.values()].map((r) => r.applicant_id) });
    const seen = new Set<string>();
    let aborted = 0;
    for (const key of [...new Set(v.keys)]) {
      const r = byKey.get(key);
      if (!r) { results.push({ key, name: '', status: 'skipped', error: 'Not on the candidate list' }); continue; }
      if (r.hidden_reason) { results.push({ key, name: r.full_name, status: 'skipped', error: HIDDEN_LABEL[r.hidden_reason] ?? r.hidden_reason }); continue; }
      if (gate.blocks({ phone: r.phone, personnelId: r.personnel_id, applicantId: r.applicant_id })) { results.push({ key, name: r.full_name, status: 'skipped', error: `Not sent: ${NOT_RECRUITABLE}` }); continue; }
      if (!r.has_consent) { results.push({ key, name: r.full_name, status: 'skipped', error: 'No text consent' }); continue; }
      if (!r.phone || r.phone.length !== 10 || seen.has(r.phone)) { results.push({ key, name: r.full_name, status: 'skipped', error: 'No valid mobile number' }); continue; }
      seen.add(r.phone);

      const lang = langFor(r, templates);
      const source = inviteSource(r.kind, r.on_bench);
      const code = newInviteCode();
      const codeHash = await sha256Hex(code);
      // Reserve this person for this Send click. A double tap, a retry or another staff member sending at the
      // same moment stops here: one invite per person and phone per posting per click, and per 7 days.
      const { data: claim, error: claimErr } = await db.rpc('_invite_link_claim', {
        p_posting: posting.id, p_position: v.position_id ?? null, p_msg_position: r.msg_position_id, p_key: r.key, p_phone: r.phone,
        p_lang: lang, p_source: source, p_batch: v.batch_id, p_code_hash: codeHash, p_user: user.id, p_dry_run: dry,
      });
      if (claimErr || (!claim?.id && !claim?.skip)) {
        const dup = claimErr?.code === '23505';
        if (!dup) console.error('[invite-candidates] claim failed', claimErr?.code);
        results.push({ key, name: r.full_name, status: 'skipped', error: dup ? HIDDEN_LABEL.duplicate_batch : 'Could not prepare the personal link' });
        continue;
      }
      if (claim.skip) { results.push({ key, name: r.full_name, status: 'skipped', error: HIDDEN_LABEL[claim.skip] ?? claim.skip }); continue; }
      const linkId: string = claim.id;

      const built = buildInviteText(r, meta as PostingMeta, templates, shortLink(site, code));
      // Read back what was stored and the person's phone on file right now, independently of the list.
      const { data: link } = await db.from('candidate_invite_links').select('id, recipient_key, phone, code_hash, language, job_posting_id, batch_id').eq('id', linkId).maybeSingle();
      const to = `+1${(link as LinkRow | null)?.phone ?? ''}`;
      const problem = bindingProblem({
        link: link as LinkRow | null, row: r, currentPhone: await phoneOnFile(db, r), to, text: built.text, code, codeHash,
        postingId: posting.id, batchId: v.batch_id, lang: built.lang,
      });
      if (problem) {
        aborted++;
        console.error('[invite-candidates] send aborted', problem);
        await db.from('candidate_invite_links').update({ status: 'aborted', error: problem }).eq('id', linkId);
        await db.from('audit_logs').insert({
          user_id: user.id, user_email: user.email, action_type: 'candidate_invite_aborted', resource_type: 'job_posting', resource_id: posting.id, success: false,
          metadata: { reason: problem, recipient: r.key, batch_id: v.batch_id, link_id: linkId, dry_run: dry },
        });
        results.push({ key, name: r.full_name, status: 'failed', language: built.lang, error: 'Stopped by the safety check (the link did not match this person). Nothing was sent.' });
        continue;
      }

      const sent = dry ? { ok: true, sid: null, error: null as string | null, code: undefined as number | undefined } : await sendText(to, built.text);
      await db.from('candidate_invite_links').update({ status: sent.ok ? 'sent' : 'failed', error: sent.error, sent_at: sent.ok ? new Date().toISOString() : null }).eq('id', linkId);
      if (dry) {
        rehearsal.push({ key, first_name: r.first_name, language: built.lang, text: built.text, chars: built.chars, segments: built.segments });
        results.push({ key, name: r.full_name, status: 'sent', language: built.lang });
        continue;
      }
      if (sent.code === 21610) {
        // The carrier says this number replied STOP: remember it so nobody texts it again.
        if (r.applicant_id) await db.from('applicants').update({ sms_opted_out: true }).eq('id', r.applicant_id);
        if (r.personnel_id) await db.from('personnel').update({ sms_opted_out: true }).eq('id', r.personnel_id);
      }
      const { error: logErr } = await db.from('candidate_invite_log').insert({
        job_posting_id: posting.id, position_id: v.position_id ?? null, kind: r.kind, personnel_id: r.personnel_id, applicant_id: r.applicant_id,
        source, language: built.lang, status: sent.ok ? 'sent' : 'failed', error: sent.error, sent_by: user.id, batch_id: v.batch_id, link_id: linkId,
      });
      if (logErr) console.error('[invite-candidates] log failed', logErr.code);
      if (r.applicant_id) {
        // Contact log: the database fills applications.contacted_at from applicant_messages. The personal link is
        // a key to this person's apply page, so the log keeps the text with the link code removed.
        const { error: msgErr } = await db.from('applicant_messages').insert({
          applicant_id: r.applicant_id, job_posting_id: posting.id, channel: 'sms', body: built.text.replace(`/i/${code}`, '/i/(personal link)'),
          status: sent.ok ? 'sent' : 'failed', error: sent.error, twilio_sid: sent.sid, created_by: user.id,
        });
        if (msgErr) console.error('[invite-candidates] contact log failed', msgErr.code);
      }
      results.push({ key, name: r.full_name, status: sent.ok ? 'sent' : 'failed', language: built.lang, ...(sent.error ? { error: sent.error } : {}) });
      await new Promise((done) => setTimeout(done, 150));
    }
    const count = (s: Result['status']) => results.filter((x) => x.status === s).length;
    await db.from('audit_logs').insert({
      user_id: user.id, user_email: user.email, action_type: dry ? 'candidate_invites_rehearsed' : 'candidate_invites_sent', resource_type: 'job_posting', resource_id: posting.id, success: true,
      metadata: { requested: v.keys.length, sent: count('sent'), failed: count('failed'), skipped: count('skipped'), aborted, batch_id: v.batch_id },
    });
    return json({ sent: count('sent'), failed: count('failed'), skipped: count('skipped'), aborted, results, ...(dry ? { dry_run: true, texts: rehearsal } : {}) });
  } catch (e) {
    console.error('[invite-candidates] failed', (e as { code?: string; message?: string })?.code ?? (e as Error)?.message);
    return json({ error: 'Could not send the invites' }, 500);
  }
});

const digits10 = (p: string | null | undefined) => { const d = String(p ?? '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : null; };
/** The phone on this person's own record at this moment (workers fall back to their application's phone, as the list does). */
// deno-lint-ignore no-explicit-any
async function phoneOnFile(db: any, r: SendRow): Promise<string | null> {
  if (r.kind === 'worker' && r.personnel_id) {
    const { data: p } = await db.from('personnel').select('phone, applicant_id').eq('id', r.personnel_id).maybeSingle();
    const own = digits10(p?.phone);
    if (own || !p?.applicant_id) return own;
    const { data: a } = await db.from('applicants').select('phone').eq('id', p.applicant_id).maybeSingle();
    return digits10(a?.phone);
  }
  if (r.kind === 'applicant' && r.applicant_id) {
    const { data: a } = await db.from('applicants').select('phone').eq('id', r.applicant_id).maybeSingle();
    return digits10(a?.phone);
  }
  return null;
}
