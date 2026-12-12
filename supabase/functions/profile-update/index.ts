// "Finish your profile": reads and saves a person's missing profile items (profile_gaps is the single rule).
// Who the person is comes from exactly one of:
//   - a personal link staff texted (profile_update_requests token, stored hashed),
//   - their assignment confirmation link (assignment_confirmations token),
//   - their signed-in worker portal session.
// Staff actions (request_preview / request_send) text that personal link on an explicit click only.
import { agencyBrandFor } from '../_shared/agencyBrand.ts';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { sha256Hex } from '../_shared/applyShortcuts.ts';
import { ProfilePatch, cleanPatch } from '../_shared/profilePatch.ts';
import { sendText, siteUrl, staffUser, toE164 } from '../_shared/twilioSend.ts';
import { Devices, contactsOf, deviceOk, lockedInfo } from '../_shared/linkGate.ts';

const Who = { token: z.string().min(20).max(200).optional(), confirm_token: z.string().min(20).max(200).optional(), devices: Devices };
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get'), ...Who }).strict(),
  z.object({ action: z.literal('photo'), ...Who, type: z.enum(['image/jpeg', 'image/png', 'image/webp']), bytes: z.string().min(8).max(11000000) }).strict(),
  z.object({ action: z.literal('save'), ...Who, patch: ProfilePatch }).strict(),
  // Agency workers only: emergency contact, languages, certifications and a government ID.
  z.object({ action: z.literal('extras_save'), ...Who, extras: z.object({
    emergency: z.object({ name: z.string().trim().min(2).max(120), relationship: z.string().trim().max(60).optional(), phone: z.string().trim().min(7).max(25) }).strict().optional(),
    languages: z.array(z.enum(['English', 'Spanish', 'Portuguese', 'Haitian Creole', 'Other'])).max(5).optional(),
    add_certifications: z.array(z.object({ name: z.string().trim().min(2).max(160), organization: z.string().trim().max(160).optional(), expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict()).max(10).optional(),
    remove_certifications: z.array(z.string().uuid()).max(30).optional(),
  }).strict() }).strict(),
  z.object({ action: z.literal('id_upload'), ...Who, type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']), bytes: z.string().min(8).max(11000000) }).strict(),
  // Agency workers only: the agency-branded form (legal name, optional email and home ZIP; then the location answer and the employer acceptance at Submit).
  z.object({ action: z.literal('agency_save'), ...Who, basics: z.object({ first_name: z.string().trim().min(1).max(60).optional(), last_name: z.string().trim().min(1).max(60).optional(),
    email: z.string().trim().max(255).optional(), zip: z.string().trim().max(10).optional() }).strict() }).strict(),
  z.object({ action: z.literal('agency_submit'), ...Who, employer_ack: z.boolean(), location: z.boolean(), text_consent: z.boolean(), email_consent: z.boolean().optional(), language: z.enum(['en', 'es']) }).strict(),
  z.object({ action: z.literal('cert_upload'), ...Who, cert_id: z.string().uuid(), type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']), bytes: z.string().min(8).max(11000000) }).strict(),
  z.object({ action: z.literal('request_preview'), entity_type: z.enum(['applicant', 'personnel']), entity_id: z.string().uuid() }).strict(),
  z.object({ action: z.literal('request_send'), entity_type: z.enum(['applicant', 'personnel']), entity_id: z.string().uuid() }).strict(),
]);

export const REQUEST_TEXT = {
  en: (first: string, link: string) => `Fairfield Response Group: Hi ${first}, please take a minute to finish your profile so we can place you faster: ${link} Reply STOP to opt out.`,
  es: (first: string, link: string) => `Fairfield Response Group: Hola ${first}, toma un minuto para completar tu perfil y poder asignarte más rápido: ${link} Responde STOP para no recibir mensajes.`,
};

type Entity = { type: 'applicant' | 'personnel'; id: string; requestId?: string; viaLink?: boolean };

// deno-lint-ignore no-explicit-any
async function resolve(req: Request, db: any, v: { token?: string; confirm_token?: string }): Promise<Entity | null> {
  const now = new Date().toISOString();
  if (v.token) {
    const { data } = await db.from('profile_update_requests').select('id, entity_type, entity_id').eq('token_hash', await sha256Hex(v.token)).gt('expires_at', now).maybeSingle();
    return data ? { type: data.entity_type, id: data.entity_id, requestId: data.id, viaLink: true } : null;
  }
  if (v.confirm_token) {
    const { data } = await db.from('assignment_confirmations').select('personnel_id, expires_at').eq('token_hash', await sha256Hex(v.confirm_token)).maybeSingle();
    return data && (!data.expires_at || data.expires_at > now) ? { type: 'personnel', id: data.personnel_id, viaLink: true } : null;
  }
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const { data: { user }, error } = await db.auth.getUser(auth.replace('Bearer ', ''));
  if (error || !user) return null;
  const { data } = await db.from('personnel').select('id').eq('user_id', user.id).is('deleted_at', null).limit(1).maybeSingle();
  return data ? { type: 'personnel', id: data.id } : null;
}

// deno-lint-ignore no-explicit-any
async function gapsOf(db: any, e: Entity) {
  const { data, error } = await db.rpc('_profile_gaps_core', { p_type: e.type, p_id: e.id, p_posting_id: null });
  if (error) throw error;
  return ((data ?? []) as { gap: string; level: string; reason: string; ord: number }[]).sort((a, b) => a.ord - b.ord).map(({ gap, level, reason }) => ({ gap, level, reason }));
}

// deno-lint-ignore no-explicit-any
async function extrasOf(db: any, e: Entity) {
  if (e.type !== 'personnel') return null;
  const { data, error } = await db.rpc('agency_worker_extras', { p_personnel: e.id });
  if (error) throw error;
  return data ?? null;
}

// The agency-branded form's own fields; null unless the person works for a vendor marked as a staffing agency.
// deno-lint-ignore no-explicit-any
async function formOf(db: any, e: Entity) {
  if (e.type !== 'personnel') return null;
  const { data, error } = await db.rpc('agency_worker_form', { p_personnel: e.id });
  if (error) throw error;
  return data ?? null;
}

// Who we may text and in which language. Same rules as every other recruiting text: a mobile number,
// text consent on file, no STOP, not do-not-rehire.
// deno-lint-ignore no-explicit-any
async function contactOf(db: any, type: 'applicant' | 'personnel', id: string) {
  // deno-lint-ignore no-explicit-any
  let a: any = null, p: any = null;
  if (type === 'personnel') {
    const r = await db.from('personnel').select('id, first_name, phone, status, sms_consent_at, sms_opted_out, applicant_id').eq('id', id).is('deleted_at', null).maybeSingle();
    p = r.data; if (!p) return null;
    if (p.applicant_id) a = (await db.from('applicants').select('id, first_name, phone, sms_consent_at, sms_opted_out, do_not_rehire, consent_language').eq('id', p.applicant_id).maybeSingle()).data;
  } else {
    a = (await db.from('applicants').select('id, first_name, phone, sms_consent_at, sms_opted_out, do_not_rehire, consent_language').eq('id', id).is('merged_into_id', null).maybeSingle()).data;
    if (!a) return null;
  }
  let consent = !!(p?.sms_consent_at || a?.sms_consent_at);
  if (!consent && a?.id) consent = ((await db.from('applications').select('id', { count: 'exact', head: true }).eq('applicant_id', a.id).eq('sms_consent', true)).count ?? 0) > 0;
  const to = toE164(p?.phone || a?.phone);
  const reason = !to ? 'No valid mobile number' : (p?.sms_opted_out || a?.sms_opted_out) ? 'Opted out of texts (STOP)'
    : (p?.status === 'do_not_hire' || a?.do_not_rehire) ? 'Do not rehire' : !consent ? 'No text consent on file' : null;
  return { to, reason, first: (p?.first_name || a?.first_name || '').trim(), lang: a?.consent_language === 'es' ? 'es' as const : 'en' as const, applicantId: a?.id ?? null, personnelId: p?.id ?? null };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 11500000) return json({ error: 'File too large' }, 400);
    const parsed = Body.safeParse(JSON.parse(raw));
    if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    const v = parsed.data, db = service();

    if (v.action === 'request_preview' || v.action === 'request_send') {
      const user = await staffUser(req, db);
      if (!user) return json({ error: 'Forbidden' }, 403);
      const c = await contactOf(db, v.entity_type, v.entity_id);
      if (!c) return json({ error: 'Person not found' }, 404);
      const gaps = await gapsOf(db, { type: v.entity_type, id: v.entity_id });
      const sample = REQUEST_TEXT[c.lang](c.first || 'there', `${siteUrl()}/profile/…`);
      if (v.action === 'request_preview') return json({ message: sample, language: c.lang, can_text: !c.reason, reason: c.reason, gaps });
      if (c.reason || !c.to) return json({ error: c.reason ?? 'Cannot text this person' }, 409);
      if (!gaps.length) return json({ error: 'This profile has nothing missing' }, 409);
      const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
      const { data: reqRow, error: insErr } = await db.from('profile_update_requests').insert({
        entity_type: v.entity_type, entity_id: v.entity_id, token_hash: await sha256Hex(token), created_by: user.id,
        expires_at: new Date(Date.now() + 14 * 86400000).toISOString(),
      }).select('id').single();
      if (insErr) throw insErr;
      const text = REQUEST_TEXT[c.lang](c.first || 'there', `${siteUrl()}/profile/${token}`);
      const sent = await sendText(c.to, text);
      if (sent.ok) await db.from('profile_update_requests').update({ sent_at: new Date().toISOString() }).eq('id', reqRow.id);
      else await db.from('profile_update_requests').delete().eq('id', reqRow.id);
      if (sent.code === 21610) {
        if (c.applicantId) await db.from('applicants').update({ sms_opted_out: true }).eq('id', c.applicantId);
        if (c.personnelId) await db.from('personnel').update({ sms_opted_out: true }).eq('id', c.personnelId);
      }
      // Contact log. The stored copy never holds the private link.
      const logged = REQUEST_TEXT[c.lang](c.first || 'there', '[personal link]');
      if (c.applicantId) {
        const { error: logErr } = await db.from('applicant_messages').insert({ applicant_id: c.applicantId, channel: 'sms', body: logged, status: sent.ok ? 'sent' : 'failed', error: sent.error, twilio_sid: sent.sid, created_by: user.id });
        if (logErr) console.error('[profile-update] contact log failed', logErr.code);
      } else if (c.personnelId) {
        const { error: logErr } = await db.from('messages').insert({ recipient_type: 'personnel', recipient_id: c.personnelId, recipient_name: c.first || 'Worker', recipient_phone: c.to, content: logged, status: sent.ok ? 'sent' : 'failed', external_id: sent.sid, error_message: sent.error, sent_by: user.id, sent_at: sent.ok ? new Date().toISOString() : null });
        if (logErr) console.error('[profile-update] message log failed', logErr.code);
      }
      await db.from('audit_logs').insert({ user_id: user.id, user_email: user.email, action_type: 'profile_update_requested', resource_type: v.entity_type, resource_id: v.entity_id, success: sent.ok, metadata: { gaps: gaps.map((g) => g.gap) } });
      return sent.ok ? json({ sent: true }) : json({ sent: false, error: sent.error }, 502);
    }

    const who = await resolve(req, db, v);
    if (!who) return json({ error: 'unavailable' }, 404);

    // A texted link can be forwarded: nothing about the person, and no save, until this device entered the
    // code sent to the phone (or email) on file. The signed-in worker portal needs no code.
    if (who.viaLink) {
      // deno-lint-ignore no-explicit-any
      const row: any = who.type === 'personnel'
        ? (await db.from('personnel').select('phone, email, applicant_id').eq('id', who.id).maybeSingle()).data
        : (await db.from('applicants').select('phone, email').eq('id', who.id).maybeSingle()).data;
      let contacts = contactsOf(row?.phone, row?.email);
      if (!contacts.some((c) => c.type === 'phone') && row?.applicant_id) {
        const a = (await db.from('applicants').select('phone, email').eq('id', row.applicant_id).maybeSingle()).data;
        contacts = [...contactsOf(a?.phone, null), ...contacts];
      }
      if (!(await deviceOk(db, contacts, v.devices))) {
        if (v.action !== 'get') return json({ error: 'verification_required' }, 401);
        if (who.requestId) await db.from('profile_update_requests').update({ opened_at: new Date().toISOString() }).eq('id', who.requestId).is('opened_at', null);
        return json({ ok: true, ...lockedInfo(contacts), gaps: [], brand: who.type === 'personnel' ? await agencyBrandFor(db, who.id) : null });
      }
    }

    if (v.action === 'get') {
      if (who.requestId) await db.from('profile_update_requests').update({ opened_at: new Date().toISOString() }).eq('id', who.requestId).is('opened_at', null);
      const first = who.type === 'personnel'
        ? (await db.from('personnel').select('first_name').eq('id', who.id).maybeSingle()).data?.first_name
        : (await db.from('applicants').select('first_name').eq('id', who.id).maybeSingle()).data?.first_name;
      return json({ ok: true, first_name: first ?? '', gaps: await gapsOf(db, who), extras: await extrasOf(db, who), form: await formOf(db, who), brand: who.type === 'personnel' ? await agencyBrandFor(db, who.id) : null });
    }

    if (v.action === 'agency_save' || v.action === 'agency_submit' || v.action === 'cert_upload') {
      if (!(await formOf(db, who))) return json({ error: 'Not available for this profile' }, 409);
      if (v.action === 'agency_save') {
        const { data, error } = await db.rpc('agency_worker_form_save', { p_personnel: who.id, p: v.basics });
        if (error) throw error;
        return json({ ok: true, errors: data?.errors ?? [], form: data?.form ?? null });
      }
      if (v.action === 'agency_submit') {
        const { data, error } = await db.rpc('agency_worker_form_submit', { p_personnel: who.id, p: { employer_ack: v.employer_ack, location: v.location, text_consent: v.text_consent, email_consent: v.email_consent === true, language: v.language } });
        if (error) throw error;
        if (data?.ok && who.requestId) await db.from('profile_update_requests').update({ completed_at: new Date().toISOString() }).eq('id', who.requestId).is('completed_at', null);
        return json({ ok: !!data?.ok, missing: data?.missing ?? [], form: data?.form ?? null });
      }
      // Optional copy of a certification the worker already listed.
      const own = await db.from('personnel_certifications').select('id').eq('id', v.cert_id).eq('personnel_id', who.id).maybeSingle();
      if (own.error) throw own.error;
      if (!own.data) return json({ error: 'Certification not found' }, 404);
      const cb = Uint8Array.from(atob(v.bytes), (c) => c.charCodeAt(0));
      if (cb.length > 8 * 1024 * 1024) return json({ error: 'File too large' }, 400);
      const cext = v.type === 'application/pdf' ? 'pdf' : v.type === 'image/png' ? 'png' : v.type === 'image/webp' ? 'webp' : 'jpg';
      const cpath = `agency/${who.id}/certification-${crypto.randomUUID()}.${cext}`;
      const cup = await db.storage.from('personnel-documents').upload(cpath, cb, { contentType: v.type, upsert: false });
      if (cup.error) throw cup.error;
      const set = await db.from('personnel_certifications').update({ document_url: cpath }).eq('id', v.cert_id).eq('personnel_id', who.id);
      if (set.error) throw set.error;
      return json({ ok: true, extras: await extrasOf(db, who) });
    }

    if (v.action === 'extras_save' || v.action === 'id_upload') {
      // Only a worker of a staffing agency has these; everyone else gets the normal onboarding instead.
      if (who.type !== 'personnel' || !(await extrasOf(db, who))) return json({ error: 'Not available for this profile' }, 409);
      if (v.action === 'extras_save') {
        const { data, error } = await db.rpc('agency_worker_extras_save', { p_personnel: who.id, p: v.extras });
        if (error) return json({ error: error.code === 'P0001' ? error.message : 'Could not save' }, error.code === 'P0001' ? 400 : 500);
        return json({ ok: true, extras: data });
      }
      const bytes = Uint8Array.from(atob(v.bytes), (c) => c.charCodeAt(0));
      if (bytes.length > 8 * 1024 * 1024) return json({ error: 'File too large' }, 400);
      const ext = v.type === 'application/pdf' ? 'pdf' : v.type === 'image/png' ? 'png' : v.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `agency/${who.id}/government_id-${crypto.randomUUID()}.${ext}`;
      const up = await db.storage.from('personnel-documents').upload(path, bytes, { contentType: v.type, upsert: false });
      if (up.error) throw up.error;
      // The newest ID replaces the row; older files stay in private storage.
      await db.from('personnel_documents').delete().eq('personnel_id', who.id).eq('document_type', 'government_id').like('file_path', `agency/${who.id}/%`);
      const ins = await db.from('personnel_documents').insert({ personnel_id: who.id, document_type: 'government_id', file_name: `government_id.${ext}`, file_path: path, file_type: v.type, file_size: bytes.length });
      if (ins.error) throw ins.error;
      return json({ ok: true, extras: await extrasOf(db, who) });
    }

    if (v.action === 'photo') {
      const bytes = Uint8Array.from(atob(v.bytes), (c) => c.charCodeAt(0));
      if (bytes.length > 8 * 1024 * 1024) return json({ error: 'File too large' }, 400);
      const ext = v.type === 'image/png' ? 'png' : v.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `profile-photos/${crypto.randomUUID()}.${ext}`;
      const up = await db.storage.from('application-files').upload(path, bytes, { contentType: v.type, upsert: false });
      if (up.error) throw up.error;
      const signed = await db.storage.from('application-files').createSignedUrl(path, 600);
      if (signed.error) throw signed.error;
      // The reference alone grants no access: the bucket is private.
      return json({ reference: db.storage.from('application-files').getPublicUrl(path).data.publicUrl, preview: signed.data.signedUrl });
    }

    // save
    const patch = cleanPatch(v.patch, Deno.env.get('SUPABASE_URL') ?? '');
    const { data, error } = await db.rpc('save_profile_update', { p_type: who.type, p_id: who.id, p_patch: patch, p_posting_id: null });
    if (error) throw error;
    const gaps = (data?.gaps ?? []) as { gap: string; level: string; reason: string }[];
    if (who.requestId && !gaps.some((g) => g.level !== 'optional')) {
      await db.from('profile_update_requests').update({ completed_at: new Date().toISOString() }).eq('id', who.requestId).is('completed_at', null);
    }
    return json({ ok: true, gaps, errors: data?.errors ?? [] });
  } catch (e) {
    console.error('[profile-update] failed', (e as { code?: string; message?: string })?.code ?? (e as Error)?.message);
    return json({ error: 'Could not complete the request' }, 500);
  }
});
