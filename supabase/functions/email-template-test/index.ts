// Admin only: "Send test to me" for Settings → Emails. The test goes to the signed-in admin's own sign-in
// address and nowhere else: no recipient is accepted from the request. It renders with sample details and the
// wording on screen (saved or not), so nothing about a real person is used. "status" reads back the delivery
// event of tests this admin just sent.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { ADMIN_ROLES, requireCaller } from '../_shared/requireCaller.ts';
import { EMAIL_KEYS, sampleExtras, sampleVars, validateContent } from '../_shared/emailTemplates.ts';
import { publicSiteUrl, sendTemplateEmail, textNumber } from '../_shared/emailSend.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const Body = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('send'), key: z.enum(EMAIL_KEYS), lang: z.enum(['en', 'es']),
    draft: z.object({ subject: z.string().min(1).max(200), preheader: z.string().max(200), body: z.string().min(1).max(6000) }).strict().optional(),
  }).strict(),
  z.object({ action: z.literal('status'), ids: z.array(z.string().min(8).max(80)).min(1).max(20) }).strict(),
  z.object({ action: z.literal('info') }).strict(),
]);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const caller = await requireCaller(req, ADMIN_ROLES);
  if (caller instanceof Response) return caller;
  // A person, not another server function: the test has to belong to someone's own inbox.
  if (!caller.uid) return json({ error: 'Sign in required' }, 401);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const v = parsed.data;
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: me } = await db.auth.admin.getUserById(caller.uid);
    const to = me?.user?.email ?? '';
    if (v.action === 'info') return json({ to, text_number: textNumber() });
    if (v.action === 'status') {
      const key = Deno.env.get('RESEND_API_KEY');
      if (!key) return json({ error: 'Email service not configured' }, 500);
      const out: Record<string, string | null> = {};
      for (const id of v.ids) {
        // Only tests addressed to this admin are reported.
        const r = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${key}` } });
        if (!r.ok) { out[id] = null; continue; }
        const d = await r.json();
        out[id] = Array.isArray(d?.to) && d.to.length === 1 && String(d.to[0]).toLowerCase() === to.toLowerCase() ? String(d.last_event ?? '') : null;
      }
      return json({ events: out });
    }
    if (!to) return json({ error: 'Your account has no email address' }, 400);
    if (v.draft) {
      const problems = validateContent(v.key, v.draft);
      if (problems.length) return json({ error: problems.join(' ') }, 400);
    }
    const stored = v.draft ? { [`subject_${v.lang}`]: v.draft.subject, [`preheader_${v.lang}`]: v.draft.preheader, [`body_${v.lang}`]: v.draft.body } : undefined;
    const vars = sampleVars(v.key, v.lang, textNumber());
    if (vars.link) vars.link = String(vars.link).replace('https://fairfieldrg.com', publicSiteUrl());
    const sent = await sendTemplateEmail(db, v.key, v.lang, to, vars, sampleExtras(v.key, v.lang), { stored, subjectPrefix: '[TEST] ', test: true });
    if (!sent.ok) { console.error('[email-template-test] send failed:', sent.error); return json({ error: 'The test could not be sent' }, 502); }
    return json({ sent: true, to, id: sent.id, subject: sent.subject });
  } catch (e) {
    console.error('[email-template-test] failed:', (e as Error).message);
    return json({ error: 'The test could not be sent' }, 500);
  }
});
