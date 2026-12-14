// Free address check for the onboarding Address step: asks the US Census Geocoder (no key) whether the address
// exists and returns only match yes/no and the map point. Called with a live onboarding link; nothing is stored
// or logged here, and a Census outage answers "unknown" so the worker is never held up.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';

const Body = z.object({
  token: z.string().min(16).max(200),
  street: z.string().trim().min(3).max(120),
  city: z.string().trim().min(1).max(80),
  state: z.string().trim().regex(/^[A-Za-z]{2}$/),
  zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/),
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  let raw: unknown;
  try { raw = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { token, street, city, state, zip } = parsed.data;

  // Only someone holding a live onboarding link may use this.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: link, error: linkError } = await db.from('personnel_onboarding_tokens')
    .select('id').eq('token', token).is('used_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString()).limit(1);
  if (linkError) return json({ match: null });
  if (!link?.length) return json({ error: 'link_not_valid' }, 401);

  const q = new URLSearchParams({ address: `${street}, ${city}, ${state.toUpperCase()} ${zip.slice(0, 5)}`, benchmark: 'Public_AR_Current', format: 'json' });
  try {
    const res = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${q}`, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) { await res.body?.cancel(); return json({ match: null }); }
    const matches = (await res.json())?.result?.addressMatches;
    if (!Array.isArray(matches)) return json({ match: null });
    // A match in another state is a different place, not this address.
    const hit = matches.find((m) => String(m?.addressComponents?.state ?? '').toUpperCase() === state.toUpperCase());
    const lat = Number(hit?.coordinates?.y), lng = Number(hit?.coordinates?.x);
    if (!hit || !Number.isFinite(lat) || !Number.isFinite(lng)) return json({ match: false });
    return json({ match: true, lat, lng });
  } catch {
    return json({ match: null });
  }
});
