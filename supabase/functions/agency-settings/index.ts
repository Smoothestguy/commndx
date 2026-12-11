// Agency settings: the name an agency shows, its contact and its logo. The agency admin changes them; any active
// agency login reads them for the portal header; office staff read them for one vendor. The logo lives in the
// private `agency-logos` bucket (PNG, JPEG or WebP, 2 MB) and is only ever handed out as a short-lived link.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { STAFF_ROLES, getCaller } from '../_shared/requireCaller.ts';
import { normalizeContact } from '../_shared/contactVerification.ts';
import { LOGO_BUCKET, LOGO_MAX_BYTES, imageKind, logoUrl } from '../_shared/agencyBrand.ts';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get'), vendor_id: z.string().uuid().optional() }),
  z.object({ action: z.literal('save'), display_name: z.string().trim().max(120), contact_name: z.string().trim().max(120), contact_phone: z.string().trim().max(30) }),
  z.object({ action: z.literal('logo'), data: z.string().min(40).max(Math.ceil(LOGO_MAX_BYTES * 1.4)) }),
  z.object({ action: z.literal('logo_remove') }),
]);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const caller = await getCaller(req);
    if (!caller || caller.service || !caller.uid) return json({ error: 'Sign in required' }, 401);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    const v = parsed.data, db = service();

    let vendorId: string | null = null, role: string | null = null;
    if (caller.agency) {
      const own = await db.from('agency_portal_users').select('vendor_id, role, vendors!inner(is_staffing_agency, status, deleted_at)').eq('user_id', caller.uid).eq('status', 'active').maybeSingle();
      // deno-lint-ignore no-explicit-any
      const ov = (own.data as any)?.vendors;
      if (own.data && ov?.is_staffing_agency && ov.status === 'active' && !ov.deleted_at) { vendorId = own.data.vendor_id; role = own.data.role; }
    } else if (v.action === 'get' && v.vendor_id && caller.roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r))) vendorId = v.vendor_id;
    if (!vendorId) return json({ error: 'Not allowed' }, 403);

    const current = async () => {
      const [s, vend] = await Promise.all([
        db.from('agency_settings').select('display_name, contact_name, contact_phone, logo_path, updated_at').eq('vendor_id', vendorId).maybeSingle(),
        db.from('vendors').select('name').eq('id', vendorId).maybeSingle(),
      ]);
      if (s.error || vend.error) throw s.error ?? vend.error;
      return { vendor_name: vend.data?.name ?? '', display_name: s.data?.display_name ?? '', contact_name: s.data?.contact_name ?? '', contact_phone: s.data?.contact_phone ?? '',
        logo_url: await logoUrl(db, s.data?.logo_path ?? null), updated_at: s.data?.updated_at ?? null, _path: s.data?.logo_path ?? null };
    };
    if (v.action === 'get') { const { _path: _p, ...out } = await current(); return json(out); }

    if (role !== 'agency_admin') return json({ error: 'Only your agency admin can change agency settings' }, 403);
    const me = await db.from('profiles').select('email').eq('id', caller.uid).maybeSingle();
    const audit = (action: string, metadata: Record<string, unknown>) => db.from('audit_logs').insert({ user_id: caller.uid, user_email: me.data?.email ?? '', action_type: action, resource_type: 'vendor', resource_id: vendorId, success: true, metadata });
    const stamp = { vendor_id: vendorId, updated_by: caller.uid, updated_at: new Date().toISOString() };

    if (v.action === 'save') {
      const phone = v.contact_phone ? normalizeContact('phone', v.contact_phone) : null;
      if (v.contact_phone && !phone) return json({ error: 'Enter a 10-digit phone number' }, 400);
      if (v.display_name && v.display_name.length < 2) return json({ error: 'The name shown is too short' }, 400);
      const up = await db.from('agency_settings').upsert({ ...stamp, display_name: v.display_name || null, contact_name: v.contact_name || null, contact_phone: phone }, { onConflict: 'vendor_id' });
      if (up.error) throw up.error;
      await audit('agency_settings_saved', { display_name: v.display_name || null, contact_name: v.contact_name || null });
    } else {
      const before = (await current())._path;
      let path: string | null = null;
      if (v.action === 'logo') {
        let bytes: Uint8Array;
        try { bytes = Uint8Array.from(atob(v.data.replace(/^data:[^,]*,/, '')), (c) => c.charCodeAt(0)); } catch { return json({ error: 'The image could not be read' }, 400); }
        if (bytes.length > LOGO_MAX_BYTES) return json({ error: 'The logo must be 2 MB or smaller' }, 400);
        const kind = imageKind(bytes); // decided from the file itself, not from what the browser says
        if (!kind) return json({ error: 'Use a PNG, JPEG or WebP image' }, 400);
        path = `${vendorId}/${crypto.randomUUID()}.${kind.ext}`;
        const put = await db.storage.from(LOGO_BUCKET).upload(path, bytes, { contentType: kind.mime, upsert: false });
        if (put.error) { console.error('[agency-settings] upload failed', put.error.message); return json({ error: 'The logo could not be saved. Use a PNG, JPEG or WebP image up to 2 MB.' }, 400); }
      }
      const up = await db.from('agency_settings').upsert({ ...stamp, logo_path: path }, { onConflict: 'vendor_id' });
      if (up.error) throw up.error;
      if (before && before.startsWith(`${vendorId}/`)) await db.storage.from(LOGO_BUCKET).remove([before]);
      await audit(path ? 'agency_logo_uploaded' : 'agency_logo_removed', {});
    }
    const { _path: _p, ...out } = await current();
    return json(out);
  } catch (e) {
    console.error('[agency-settings] failed', (e as Error).message);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
});
