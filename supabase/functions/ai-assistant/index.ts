// The in-app assistant for three audiences (owner decision: read + explain only).
//   staff     admin/manager, Claude Sonnet, read-only lookups run as the signed-in person
//   worker    signed-in worker, Claude Haiku, lookups fixed to their own record; one write: "Ask staff to call me"
//   applicant apply page, no sign-in, Claude Haiku, no lookups and no records; limited per device and network
// Settings (on/off, monthly cap, daily limits) are checked before any model call.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { GatewayError } from 'npm:@lovable.dev/ai-gateway@0.2.1';
import { getCaller } from '../_shared/requireCaller.ts';
import { applicantPrompt, blocked, costCredits, MAX_TOOL_ROUNDS, MODELS, safePath, STAFF_PROMPT, toolResultText, unavailableText, workerPrompt, type Audience, type Settings } from '../_shared/aiAssistant.ts';
import { claudeTurn, type Msg, type ToolDef, type ToolResultBlock, type ToolUseBlock } from './claude.ts';
import { runStaffTool, STAFF_TOOLS } from './staffTools.ts';
import { runWorkerTool, WORKER_TOOLS, type Worker } from './workerTools.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const text = z.string().trim().min(1).max(2000);
const lang = z.enum(['en', 'es']).optional();
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('chat'), audience: z.enum(['staff', 'worker']), message: text, chat_id: z.string().uuid().optional(), lang }),
  z.object({ action: z.literal('ask'), messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(600) })).min(1).max(8), device: z.string().min(8).max(100), lang }),
  z.object({ action: z.literal('history'), audience: z.enum(['staff', 'worker']) }),
  z.object({ action: z.literal('delete_chat'), audience: z.enum(['staff', 'worker']) }),
  z.object({ action: z.literal('call_me'), reason: z.string().trim().max(200).optional() }),
  z.object({ action: z.literal('status') }),
]);

async function hmac(key: string, value: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL'), serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !serviceKey || !anonKey) return json({ error: 'Server configuration error' }, 500);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const v = parsed.data, svc = createClient(url, serviceKey);
  const uiLang: 'en' | 'es' = ('lang' in v && v.lang) || 'en';

  try {
    // Which help the owner has switched on, so the worker and apply pages can hide the Help button while it is off.
    if (v.action === 'status') {
      const s = await svc.from('ai_assistant_settings').select('worker_enabled, applicant_enabled').eq('id', 1).single();
      if (s.error) throw s.error;
      return json({ worker: !!s.data.worker_enabled, applicant: !!s.data.applicant_enabled });
    }
    // ---- who is asking -------------------------------------------------------------------------------
    const audience: Audience = v.action === 'call_me' ? 'worker' : v.action === 'ask' ? 'applicant' : v.audience;
    let uid: string | null = null, me: Worker | null = null, actor = '', actor2: string | null = null;
    if (audience !== 'applicant') {
      const caller = await getCaller(req);
      if (!caller?.uid) return json({ error: 'Sign in required' }, 401);
      uid = caller.uid; actor = caller.uid;
      if (audience === 'staff' && !caller.roles.some((r) => r === 'admin' || r === 'manager')) return json({ error: 'The assistant is for admins and managers.' }, 403);
      if (audience === 'worker') {
        // The worker is whoever this session belongs to. No id is ever taken from the request or from the model.
        const p = await svc.from('personnel').select('id, first_name, last_name, phone, email').eq('user_id', uid).is('merged_into_id', null).limit(1).maybeSingle();
        if (p.error) throw p.error;
        if (!p.data) return json({ error: 'This help is for worker accounts.' }, 403);
        me = p.data as Worker;
      }
    } else if (v.action === 'ask') {
      const ip = (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown').trim();
      actor = 'net:' + await hmac(serviceKey, 'ai-applicant-ip:' + ip); actor2 = 'dev:' + await hmac(serviceKey, 'ai-applicant-device:' + v.device);
    }

    // ---- actions that never call the model -------------------------------------------------------------
    if (v.action === 'history') {
      const c = await svc.from('ai_chats').select('id').eq('user_id', uid).eq('audience', audience).order('last_message_at', { ascending: false }).limit(1).maybeSingle();
      if (!c.data) return json({ chat_id: null, messages: [] });
      const m = await svc.from('ai_chat_messages').select('id, role, content, links, created_at').eq('chat_id', c.data.id).order('created_at', { ascending: true }).limit(60);
      return json({ chat_id: c.data.id, messages: m.data ?? [] });
    }
    if (v.action === 'delete_chat') {
      const d = await svc.from('ai_chats').delete().eq('user_id', uid).eq('audience', audience);
      if (d.error) throw d.error;
      return json({ deleted: true });
    }
    if (v.action === 'call_me') {
      const on = await svc.from('ai_assistant_settings').select('worker_enabled').eq('id', 1).single();
      if (on.error) throw on.error;
      if (!on.data.worker_enabled) return json({ sent: false, unavailable: 'off' });
      // The only write the assistant feature makes: one notice in the staff bell. Nobody is texted or emailed.
      const who = [me!.first_name, me!.last_name].filter(Boolean).join(' ') || 'A worker';
      const key = `worker_call_${me!.id}`;
      const recent = await svc.from('admin_notifications').select('id').eq('group_key', key).gte('created_at', new Date(Date.now() - 30 * 60_000).toISOString()).limit(1);
      if (recent.data?.length) return json({ sent: true, already: true });
      if (!who.startsWith('ZZ TEST')) {
        const staff = await svc.from('user_roles').select('user_id').in('role', ['admin', 'manager']);
        const reason = (v.reason ?? '').replace(/\s+/g, ' ').trim();
        const rows = [...new Set((staff.data ?? []).map((r: { user_id: string }) => r.user_id))].map((user_id) => ({ user_id, title: `Call request: ${who}`,
          message: `${who} asked for a call from staff.${reason ? ` Reason (their words): "${reason}"` : ''}`, notification_type: 'worker_call_request', is_read: false, priority: 'high', link_url: `/personnel/${me!.id}`, related_id: me!.id, group_key: key }));
        if (rows.length) { const n = await svc.from('admin_notifications').insert(rows); if (n.error) throw n.error; }
      }
      await svc.from('ai_tool_calls').insert({ audience: 'worker', user_id: uid, tool: 'ask_staff_to_call_me', args: {}, ok: true });
      return json({ sent: true });
    }

    // ---- may it answer? (on/off, monthly cap, daily limit) ----------------------------------------------
    const set = await svc.from('ai_assistant_settings').select('staff_enabled, worker_enabled, applicant_enabled, monthly_cap_credits, staff_daily_limit, worker_daily_limit, applicant_daily_limit').eq('id', 1).single();
    if (set.error) throw set.error;
    const now = new Date(), monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString(), dayAgo = new Date(now.getTime() - 86400_000).toISOString();
    const [month, today, today2] = await Promise.all([
      svc.from('ai_usage_events').select('cost_credits').gte('created_at', monthStart).limit(100000),
      svc.from('ai_usage_events').select('id', { count: 'exact', head: true }).eq('actor_key', actor).gte('created_at', dayAgo),
      actor2 ? svc.from('ai_usage_events').select('id', { count: 'exact', head: true }).eq('actor_key2', actor2).gte('created_at', dayAgo) : Promise.resolve({ count: 0 }),
    ]);
    const spent = (month.data ?? []).reduce((n: number, r: { cost_credits: number }) => n + Number(r.cost_credits), 0);
    const why = blocked(set.data as Settings, audience, spent, Math.max(today.count ?? 0, today2.count ?? 0));
    if (why) return json({ content: unavailableText(why, uiLang), unavailable: why, links: [] });

    // ---- the conversation -------------------------------------------------------------------------------
    let chatId: string | null = null;
    const messages: Msg[] = [];
    if (v.action === 'ask') {
      for (const m of v.messages) if (m.content.trim()) messages.push({ role: m.role, content: m.content.trim() });
      if (messages[messages.length - 1]?.role !== 'user') return json({ error: 'Ask a question.' }, 400);
      while (messages.length && messages[0].role !== 'user') messages.shift();
    } else {
      if (v.chat_id) { const c = await svc.from('ai_chats').select('id').eq('id', v.chat_id).eq('user_id', uid).eq('audience', audience).maybeSingle(); chatId = c.data?.id ?? null; }
      if (!chatId) { const c = await svc.from('ai_chats').insert({ audience, user_id: uid, personnel_id: me?.id ?? null }).select('id').single(); if (c.error) throw c.error; chatId = c.data.id; }
      const hist = await svc.from('ai_chat_messages').select('role, content').eq('chat_id', chatId).order('created_at', { ascending: false }).limit(10);
      for (const m of (hist.data ?? []).reverse()) messages.push({ role: m.role as 'user' | 'assistant', content: m.content });
      while (messages.length && messages[0].role !== 'user') messages.shift();
      messages.push({ role: 'user', content: v.message });
      await svc.from('ai_chat_messages').insert({ chat_id: chatId, role: 'user', content: v.message });
    }

    const system = audience === 'staff' ? `${STAFF_PROMPT}\nNow: ${now.toISOString()} (UTC). Company time zone: America/Chicago.` : audience === 'worker' ? workerPrompt(uiLang) : applicantPrompt(uiLang);
    const tools: ToolDef[] = audience === 'staff' ? STAFF_TOOLS : audience === 'worker' ? WORKER_TOOLS : [];
    // Staff lookups run as the signed-in person, so the existing access rules decide what they can see.
    const userDb = audience === 'staff' ? createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } }) : null;
    const links = new Map<string, string>(), actions: { type: 'navigate'; path: string }[] = [];
    let input = 0, output = 0, rounds = 0, answer = '';
    try {
      for (;;) {
        const turn = await claudeTurn(audience, system, messages, tools, rounds < MAX_TOOL_ROUNDS);
        input += turn.input; output += turn.output;
        const uses = turn.blocks.filter((b): b is ToolUseBlock => b.type === 'tool_use');
        answer = turn.blocks.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('\n').trim();
        if (!uses.length || rounds >= MAX_TOOL_ROUNDS) break;
        rounds++;
        const results: ToolResultBlock[] = [];
        for (const u of uses) {
          const started = Date.now(); let result: Record<string, unknown>, ok = true, error: string | null = null;
          try { result = audience === 'staff' ? await runStaffTool({ user: userDb, svc }, u.name, u.input) : await runWorkerTool(svc, me!, u.name); }
          catch (e) { ok = false; error = (e as Error).message.slice(0, 200); result = { error: 'That lookup failed.' }; }
          if (result.action === 'navigate' && typeof result.path === 'string') actions.push({ type: 'navigate', path: result.path });
          const count = Object.values(result).reduce((n: number, x) => n + (Array.isArray(x) ? x.length : 0), 0);
          // The log keeps which lookup ran and for which record, never what it returned.
          await svc.from('ai_tool_calls').insert({ chat_id: chatId, audience, user_id: uid, tool: u.name, args: audience === 'staff' ? u.input : {}, ok: ok && !result.error, row_count: count, ms: Date.now() - started, error: error ?? (typeof result.error === 'string' ? result.error : null) });
          results.push({ type: 'tool_result', tool_use_id: u.id, content: toolResultText(result), ...(ok && !result.error ? {} : { is_error: true }) });
        }
        messages.push({ role: 'assistant', content: turn.blocks }, { role: 'user', content: results });
      }
    } catch (e) {
      if (input || output) await svc.from('ai_usage_events').insert({ audience, actor_key: actor, actor_key2: actor2, model: MODELS[audience], input_tokens: input, output_tokens: output, cost_credits: costCredits(MODELS[audience], input, output), rounds });
      if (e instanceof GatewayError) { console.error('[ai-assistant] gateway', JSON.stringify({ code: e.code, status: e.httpStatus, ids: e.ids })); return json({ content: unavailableText('error', uiLang), unavailable: 'error', links: [], chat_id: chatId }); }
      throw e;
    }
    // In-app links found in the answer become buttons; anything that is not an in-app path is left as plain text.
    for (const m of answer.matchAll(/\[([^\]]{1,80})\]\(([^)\s]{1,200})\)/g)) { const p = safePath(m[2]); if (p && links.size < 6) links.set(p, m[1]); }
    const linkList = [...links.entries()].map(([path, label]) => ({ path, label }));
    if (!answer) answer = unavailableText('error', uiLang);
    await svc.from('ai_usage_events').insert({ audience, actor_key: actor, actor_key2: actor2, model: MODELS[audience], input_tokens: input, output_tokens: output, cost_credits: costCredits(MODELS[audience], input, output), rounds });
    if (chatId) {
      await svc.from('ai_chat_messages').insert({ chat_id: chatId, role: 'assistant', content: answer, links: linkList });
      await svc.from('ai_chats').update({ last_message_at: new Date().toISOString() }).eq('id', chatId);
    }
    return json({ chat_id: chatId, content: answer, links: linkList, actions });
  } catch (e) {
    console.error('[ai-assistant] failed', (e as Error).message);
    return json({ error: 'The assistant had a problem. Please try again.' }, 500);
  }
});
