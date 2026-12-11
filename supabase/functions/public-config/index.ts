// Public: the company's text number, and whether it answers calls. Nothing else, and never any credential.
// Worker-facing pages show this number (not anyone's personal phone) with an sms: link; a tel: link is offered
// only when Twilio has voice routing set for the number.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';

let cache: { at: number; body: { phone: string | null; voice: boolean } } | null = null;
const TTL_MS = 6 * 3600_000;

async function voiceRouted(sid: string, token: string, phone: string): Promise<boolean> {
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(phone)}`, {
      headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}` },
    });
    if (!r.ok) return false;
    const n = (await r.json())?.incoming_phone_numbers?.[0];
    const url = String(n?.voice_url ?? '');
    // Twilio's placeholder demo voice URL only plays a sample message; it is not a staffed line.
    return !!n && (!!n.voice_application_sid || !!n.trunk_sid || (!!url && !url.includes('demo.twilio.com')));
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const headers = { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' };
  if (cache && Date.now() - cache.at < TTL_MS) return new Response(JSON.stringify(cache.body), { headers });
  const raw = Deno.env.get('TWILIO_PHONE_NUMBER') ?? '';
  const d = raw.replace(/\D/g, '');
  const phone = d.length === 10 ? `+1${d}` : d.length === 11 && d.startsWith('1') ? `+${d}` : null;
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), token = Deno.env.get('TWILIO_AUTH_TOKEN');
  const body = { phone, voice: phone && sid && token ? await voiceRouted(sid, token, phone) : false };
  if (phone) cache = { at: Date.now(), body };
  return new Response(JSON.stringify(body), { headers });
});
