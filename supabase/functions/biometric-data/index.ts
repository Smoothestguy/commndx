// Admin-only: delete a person's face photo (file + reference) or mark a flagged photo as kept. Every action
// is written to the audit log. Legal note (comment only): face images used for identification are biometric
// identifiers under Texas CUBI and Illinois BIPA; this is the "delete on request / after retention" path.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { storageObject } from './storage.ts';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('delete'), entity_type: z.enum(['personnel', 'applicant']), entity_id: z.string().uuid() }),
  z.object({ action: z.literal('keep'), item_id: z.string().uuid() }),
]);
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const db = service();
    const bearer = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data: { user } } = bearer ? await db.auth.getUser(bearer) : { data: { user: null } };
    if (!user) return json({ error: 'Unauthorized' }, 401);
    const roles = await db.from('user_roles').select('role').eq('user_id', user.id);
    if (roles.error) throw roles.error;
    if (!roles.data?.some((r: { role: string }) => r.role === 'admin')) return json({ error: 'Admin access required' }, 403);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
    const v = parsed.data, now = new Date().toISOString();

    if (v.action === 'keep') {
      const u = await db.from('biometric_review_items').update({ resolved_at: now, resolved_by: user.id, resolution: 'kept' }).eq('id', v.item_id).is('resolved_at', null).select('entity_type,entity_id').maybeSingle();
      if (u.error) throw u.error;
      if (!u.data) return json({ error: 'Already reviewed' }, 409);
      await db.from('audit_logs').insert({ user_id: user.id, user_email: user.email, action_type: 'biometric_photo_kept', resource_type: u.data.entity_type, resource_id: u.data.entity_id, success: true, metadata: { review_item: v.item_id } });
      return json({ ok: true });
    }

    // Collect every record that holds this person's face photo, then clear them all.
    const urls: string[] = [];
    let applicantId: string | null = null, personnelIds: string[] = [];
    if (v.entity_type === 'personnel') {
      const p = await db.from('personnel').select('id,photo_url,applicant_id').eq('id', v.entity_id).maybeSingle();
      if (p.error) throw p.error; if (!p.data) return json({ error: 'Not found' }, 404);
      personnelIds = [p.data.id]; applicantId = p.data.applicant_id; if (p.data.photo_url) urls.push(p.data.photo_url);
    } else {
      applicantId = v.entity_id;
      const linked = await db.from('personnel').select('id,photo_url').eq('applicant_id', v.entity_id);
      if (linked.error) throw linked.error;
      personnelIds = (linked.data ?? []).map((r: { id: string }) => r.id);
      for (const r of linked.data ?? []) if (r.photo_url) urls.push(r.photo_url);
    }
    if (applicantId) {
      const a = await db.from('applicants').select('id,photo_url').eq('id', applicantId).maybeSingle();
      if (a.error) throw a.error;
      if (!a.data && v.entity_type === 'applicant') return json({ error: 'Not found' }, 404);
      if (a.data?.photo_url) urls.push(a.data.photo_url);
    }
    let removed = 0;
    const seen = new Set<string>();
    for (const url of urls) {
      const obj = storageObject(url);
      if (!obj || seen.has(`${obj.bucket}/${obj.path}`)) continue;
      seen.add(`${obj.bucket}/${obj.path}`);
      const r = await db.storage.from(obj.bucket).remove([obj.path]);
      if (r.error) throw r.error;
      removed += r.data?.length ?? 0;
    }
    if (personnelIds.length) { const u = await db.from('personnel').update({ photo_url: null }).in('id', personnelIds); if (u.error) throw u.error; }
    if (applicantId) { const u = await db.from('applicants').update({ photo_url: null }).eq('id', applicantId); if (u.error) throw u.error; }
    const ids = [...personnelIds.map((id) => ({ t: 'personnel', id })), ...(applicantId ? [{ t: 'applicant', id: applicantId }] : [])];
    for (const e of ids) {
      const open = await db.from('biometric_review_items').update({ resolved_at: now, resolved_by: user.id, resolution: 'deleted' }).eq('entity_type', e.t).eq('entity_id', e.id).is('resolved_at', null).select('id');
      if (open.error) throw open.error;
      if (!open.data?.length && e.t === v.entity_type && e.id === v.entity_id) {
        const ins = await db.from('biometric_review_items').insert({ entity_type: e.t, entity_id: e.id, resolved_at: now, resolved_by: user.id, resolution: 'deleted' });
        if (ins.error) throw ins.error;
      }
    }
    const log = await db.from('audit_logs').insert({ user_id: user.id, user_email: user.email, action_type: 'biometric_data_deleted', resource_type: v.entity_type, resource_id: v.entity_id, success: true, metadata: { files_removed: removed, records_cleared: ids.length } });
    if (log.error) console.error('biometric audit failed', log.error.code);
    return json({ ok: true, files_removed: removed, records_cleared: ids.length });
  } catch (e) {
    console.error('biometric-data failed', (e as { code?: string; message?: string })?.code ?? (e as Error)?.message);
    return json({ error: 'Could not complete the request' }, 500);
  }
});
