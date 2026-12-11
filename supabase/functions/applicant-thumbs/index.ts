// Small profile photos for one page of the applicants list, in a single request.
// The browser sends application ids only; the photo paths are read here, so it cannot ask for arbitrary files.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { requireCaller } from '../_shared/requireCaller.ts';
import { BUCKET, photoPath } from './photoPath.ts';

const TTL = 3600;
const SIZE = 96;
const schema = z.object({ application_ids: z.array(z.string().uuid()).min(1).max(100) }).strict();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const caller = await requireCaller(req, ['admin', 'manager', 'user']);
    if (caller instanceof Response) return caller;
    const input = schema.safeParse(await req.json().catch(() => null));
    if (!input.success) return json({ error: input.error.flatten() }, 400);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: rows, error } = await db.from('applications').select('id, applicants(photo_url)').in('id', input.data.application_ids);
    if (error) throw error;
    const wanted = (rows ?? []).map((r: any) => ({ id: r.id as string, path: photoPath(r.applicants?.photo_url) })).filter((r) => r.path) as { id: string; path: string }[];
    if (!wanted.length) return json({ photos: {}, expires_in: TTL });
    const paths = [...new Set(wanted.map((w) => w.path))];
    const stored = await db.from('image_optimizations').select('object_path, thumbnail_path').eq('bucket_id', BUCKET).in('object_path', paths);
    const thumbOf = new Map((stored.data ?? []).filter((s: any) => s.thumbnail_path).map((s: any) => [s.object_path as string, s.thumbnail_path as string]));
    const bucket = db.storage.from(BUCKET);
    const urlOf = new Map<string, string>();
    // Photos that already have a stored small copy: one signing call for all of them.
    const withThumb = paths.filter((p) => thumbOf.has(p));
    if (withThumb.length) {
      const signed = await bucket.createSignedUrls(withThumb.map((p) => thumbOf.get(p)!), TTL);
      (signed.data ?? []).forEach((s: any, i: number) => { if (!s.error && s.signedUrl) urlOf.set(withThumb[i], s.signedUrl); });
    }
    // The rest are resized by storage on request (about 3 KB each instead of the 1 MB original).
    await Promise.all(paths.filter((p) => !urlOf.has(p)).map(async (p) => {
      const signed = await bucket.createSignedUrl(p, TTL, { transform: { width: SIZE, height: SIZE, resize: 'cover', quality: 70 } });
      if (!signed.error && signed.data?.signedUrl) urlOf.set(p, signed.data.signedUrl);
    }));
    const photos: Record<string, string> = {};
    for (const w of wanted) { const url = urlOf.get(w.path); if (url) photos[w.id] = url; }
    return json({ photos, expires_in: TTL });
  } catch (e) {
    console.error('applicant-thumbs failed', e instanceof Error ? e.message : e);
    return json({ error: 'Photos could not load' }, 500);
  }
});
