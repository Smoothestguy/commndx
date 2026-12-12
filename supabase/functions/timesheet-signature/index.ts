import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { validSignaturePng } from '../_shared/signatureRules.ts';
import { Devices, deviceOk, lockedInfo, resolveLink } from '../_shared/linkGate.ts';
import { LOOKBACK_DAYS, localDay, requestMessage, resendWaitMs, unsignedDates } from '../_shared/signatureBundle.ts';
import { noticeBlocked, NOTICE_SKIP, signatureGrace } from '../_shared/noticeGate.ts';

// Missing-signature requests for daily timesheets. One link per person + location covers every
// unsigned worked date (multi-day). Staff actions are role-checked; public reads/writes are scoped
// to one unexpired token and only to the dates that token lists.
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const hm = (iso: string | null, zone: string) => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)) : null;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('missing'), location_id: z.string().uuid(), personnel_ids: z.array(z.string().uuid()).min(1).max(200) }),
  z.object({ action: z.literal('request'), location_id: z.string().uuid(), sheet_date: date.optional(), personnel_ids: z.array(z.string().uuid()).min(1).max(100), dry_run: z.boolean().optional(), date_from: date.optional(), date_to: date.optional(), show_times: z.boolean().optional(), presence_dates: z.array(date).min(1).max(31).optional(),
    // Admins and managers only: return the signing link for staff to pass on themselves. Nothing is texted.
    copy_only: z.boolean().optional() }),
  z.object({ action: z.literal('resend'), location_id: z.string().uuid(), personnel_id: z.string().uuid(), dry_run: z.boolean().optional() }),
  z.object({ action: z.literal('info'), token: z.string().uuid(), devices: Devices }),
  z.object({ action: z.literal('sign'), token: z.string().uuid(), date: date.optional(), signature_png_base64: z.string().max(280000), devices: Devices }),
  // Supervisor fallback when a worker cannot receive a code: admins and managers only, reason required, logged.
  z.object({ action: z.literal('mark_onsite'), location_id: z.string().uuid(), personnel_id: z.string().uuid(), date, reason: z.string().trim().min(3).max(300), stamp_png_base64: z.string().min(1).max(280000) }),
]);

async function trail(db: any, personnelId: string, locationId: string, from: string, to: string) {
  const { data, error } = await db.from('personnel_location_trail').select('visit_personnel_id,in_at,out_at,signature_url').eq('personnel_id', personnelId).eq('location_id', locationId)
    .gte('in_at', from).lte('in_at', to).order('in_at');
  if (error) throw error;
  return (data ?? []) as any[];
}
const recent = (db: any, pid: string, loc: string) => trail(db, pid, loc, new Date(Date.now() - (LOOKBACK_DAYS + 1) * 86400000).toISOString(), new Date(Date.now() + 86400000).toISOString());
async function staysFor(db: any, pid: string, loc: string, d: string, zone: string) {
  const mid = Date.parse(`${d}T12:00:00Z`);
  return (await trail(db, pid, loc, new Date(mid - 2 * 86400000).toISOString(), new Date(mid + 2 * 86400000).toISOString())).filter(s => s.in_at && s.visit_personnel_id && localDay(s.in_at, zone) === d);
}
const datesOf = (r: any): string[] => (r.dates?.length ? r.dates : [r.sheet_date]).slice().sort();
const tenDigits = (phone: unknown) => { const d = String(phone ?? '').replace(/\D/g, ''); const t = d.length === 11 && d.startsWith('1') ? d.slice(1) : d; return /^\d{10}$/.test(t) ? t : null; };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const parsed = schema.safeParse(await req.json()); if (!parsed.success) return json({ error: 'Invalid request' }, 400);
    const v = parsed.data;
    const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

    if (v.action === 'missing' || v.action === 'request' || v.action === 'resend' || v.action === 'mark_onsite') {
      const { data: u } = await db.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''));
      if (!u?.user) return json({ error: 'Unauthorized' }, 401);
      const { data: roles } = await db.from('user_roles').select('role').eq('user_id', u.user.id).in('role', ['admin', 'manager', 'customer_ops']);
      const staff = roles?.some((r: any) => r.role === 'admin' || r.role === 'manager');
      if (!staff) {
        // Customer Ops accounts: only locations of their linked customer (checked server-side with their own session).
        const asUser = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
        if (roles?.some((r: any) => r.role === 'customer_ops')) {
          const { data: ok } = await asUser.rpc('customer_ops_location_ok', { _location: v.location_id });
          if (ok !== true) return json({ error: 'Not authorized for this location' }, 403);
        } else {
          // Staffing agency accounts: only the agency's own people at a site they are rostered on (checked with their own session).
          if (v.action === 'mark_onsite') return json({ error: 'Managers only' }, 403);
          const people = v.action === 'resend' ? [v.personnel_id] : v.personnel_ids;
          const { data: ok } = await asUser.rpc('agency_ops_people_ok', { _location: v.location_id, _personnel: people });
          if (ok !== true) return json({ error: 'Managers only' }, 403);
        }
      }
      if (v.action === 'mark_onsite') {
        if (!staff) return json({ error: 'Managers only' }, 403);
        const { data: loc0, error: l0 } = await db.from('project_locations').select('name,timezone').eq('id', v.location_id).single(); if (l0) throw l0;
        const z0 = loc0.timezone || 'America/Chicago';
        const stays = await staysFor(db, v.personnel_id, v.location_id, v.date, z0);
        if (!stays.length) return json({ error: 'No entry for that day' }, 409);
        if (stays.some(s => s.signature_url)) return json({ ok: true, already: true });
        const b = v.stamp_png_base64.replace(/^data:image\/png;base64,/, '');
        let bytes: Uint8Array; try { bytes = Uint8Array.from(atob(b), c => c.charCodeAt(0)); } catch { return json({ error: 'Invalid stamp' }, 400); }
        if (!validSignaturePng(bytes)) return json({ error: 'Invalid stamp' }, 400);
        const { data: prof } = await db.from('profiles').select('first_name,last_name').eq('id', u.user.id).maybeSingle();
        const byName = `${prof?.first_name ?? ''} ${prof?.last_name ?? ''}`.trim() || u.user.email || 'Supervisor';
        const stay = stays[0], at = new Date().toISOString();
        const path = `field-signatures/${v.personnel_id}/${stay.visit_personnel_id}.png`;
        const { error: upErr } = await db.storage.from('project-documents').upload(path, bytes, { contentType: 'image/png', upsert: false });
        if (upErr) { const { data: ex } = await db.storage.from('project-documents').download(path); if (!ex) return json({ error: 'Could not save' }, 409); }
        const evidence = { method: 'supervisor_on_site', by: u.user.id, by_name: byName, reason: v.reason, at };
        const { data: done, error: we } = await db.from('visit_personnel').update({ signature_url: path, signed_at: at, signature_evidence: evidence }).eq('id', stay.visit_personnel_id).is('signature_url', null).select('id').maybeSingle();
        if (we) throw we;
        if (!done) return json({ ok: true, already: true });
        const { error: ae } = await db.from('audit_logs').insert({ user_id: u.user.id, user_email: u.user.email ?? '', action_type: 'mark_signed_on_site', resource_type: 'timesheet_signature', resource_id: stay.visit_personnel_id,
          changes_after: { signature_url: path, signed_at: at }, success: true, metadata: { supervisor_name: byName, reason: v.reason, personnel_id: v.personnel_id, location_id: v.location_id, location: loc0.name, date: v.date, at } });
        if (ae) console.error('timesheet-signature audit failed', ae.message);
        return json({ ok: true, date: v.date, by_name: byName });
      }
      const dryRun = (v.action === 'request' || v.action === 'resend') && v.dry_run === true;
      const copyOnly = v.action === 'request' && v.copy_only === true;
      if (copyOnly && (!staff || v.presence_dates)) return json({ error: 'Managers only' }, 403);
      const { data: loc, error: le } = await db.from('project_locations').select('name,timezone,worker_brand_name').eq('id', v.location_id).single(); if (le) throw le;
      const brand = (loc.worker_brand_name ?? '').trim() || null;
      const zone = loc.timezone || 'America/Chicago';
      const nowIso = new Date().toISOString();
      const pendingFor = async (pid: string) => {
        const { data, error } = await db.from('timesheet_signature_requests').select('id,token,sheet_date,dates,status,sms_status,requested_at,last_sent_at,send_count,expires_at').eq('personnel_id', pid).eq('location_id', v.location_id).eq('status', 'pending').order('requested_at', { ascending: false });
        if (error) throw error; return (data ?? []) as any[];
      };

      if (v.action === 'missing') {
        const out: any[] = [];
        for (const pid of v.personnel_ids) {
          const missing = unsignedDates(await recent(db, pid, v.location_id), zone);
          const p = (await pendingFor(pid)).find(r => Date.parse(r.expires_at) > Date.now() && datesOf(r).some(d => missing.includes(d))) ?? null;
          out.push({ personnel_id: pid, dates: missing, request: p && { requested_at: p.requested_at, last_sent_at: p.last_sent_at ?? p.requested_at, send_count: p.send_count, sms_status: p.sms_status, dates: datesOf(p), expires_at: p.expires_at } });
        }
        return json({ people: out });
      }

      const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), secret = Deno.env.get('TWILIO_AUTH_TOKEN'), from = Deno.env.get('TWILIO_PHONE_NUMBER');
      // All app domains redirect to the primary domain, so links always use it.
      const site = (Deno.env.get('SITE_URL') || 'https://fairfieldrg.com').replace(/\/$/, '');
      const showTimes = v.action === 'request' ? v.show_times !== false : true;
      const sendSms = async (to: string, body: string) => {
        if (!sid || !secret || !from) return { sms: 'failed', err: 'Text service not configured', ext: null };
        try {
          const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: 'POST', headers: { Authorization: `Basic ${btoa(`${sid}:${secret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ To: `+1${to}`, From: from, Body: body }) });
          const out = await r.json().catch(() => ({}));
          if (r.ok && out.sid) return { sms: 'sent', err: null, ext: out.sid };
          if (r.status < 500) return { sms: 'failed', err: `Text rejected (HTTP ${r.status})`, ext: null };
        } catch { /* ambiguous send stays unknown */ }
        return { sms: 'unknown', err: null, ext: null };
      };
      const audit = (p: any, to: string, id: string, dates: string[], kind: 'request' | 'resend', s: { sms: string; err: string | null; ext: string | null }, count: number) =>
        // Audit copy omits the private link.
        db.from('messages').insert({ recipient_type: 'personnel', recipient_id: p.id, recipient_name: `${p.first_name} ${p.last_name}`, recipient_phone: `+1${to}`, message_type: 'sms', direction: 'outbound', content: `Timesheet signature ${kind} for ${loc.name} ${dates.join(', ')} (private link omitted)`, payload: { kind: 'timesheet-signature', action: kind, request_id: id, dates, send_count: count }, status: s.sms === 'sent' ? 'sent' : s.sms, external_id: s.ext, error_message: s.err, sent_by: u.user.id, sent_at: s.sms === 'sent' ? new Date().toISOString() : null });

      const ids = v.action === 'resend' ? [v.personnel_id] : v.personnel_ids;
      const { data: people } = await db.from('personnel').select('id,first_name,last_name,phone').in('id', ids);
      // Agency and customer personnel: only while on this site's roster, or for 7 days after leaving the project
      // and then only for days they worked here (every date below must have a recorded stay).
      const offRoster = await noticeBlocked(db, ids, { locationId: v.location_id });
      const grace = await signatureGrace(db, offRoster, v.location_id);
      const results: any[] = [];
      for (const pid of ids) {
        const p = people?.find((x: any) => x.id === pid); if (!p) { results.push({ personnel_id: pid, status: 'skipped', reason: 'Not found' }); continue; }
        if (offRoster.has(pid) && !grace.has(pid)) { results.push({ personnel_id: pid, status: 'skipped', reason: NOTICE_SKIP }); continue; }
        const presenceMode = v.action === 'request' && !!v.presence_dates;
        if (presenceMode && showTimes) { results.push({ personnel_id: pid, status: 'skipped', reason: 'Presence dates require show_times=false' }); continue; }
        let covered: string[] = [];
        let dates = presenceMode ? [] as string[] : unsignedDates(await recent(db, pid, v.location_id), zone);
        if (presenceMode) {
          // Explicit dates-only attestation list: drop dates already signed (stay or presence) or on a live pending link.
          const want = [...new Set(v.presence_dates!)].sort();
          const { data: pres } = await db.from('timesheet_presence_signatures').select('sign_date').eq('personnel_id', pid).eq('location_id', v.location_id).in('sign_date', want);
          const presSigned = new Set((pres ?? []).map((r: any) => r.sign_date));
          const livePend = (await pendingFor(pid)).filter(r => Date.parse(r.expires_at) > Date.now());
          const onLink = new Set(livePend.flatMap(datesOf));
          for (const d of want) {
            const stays = await staysFor(db, pid, v.location_id, d, zone);
            if (presSigned.has(d) || stays.some(s => s.signature_url) || onLink.has(d)) covered.push(d); else if (!grace.has(pid) || stays.length) dates.push(d);
          }
        }
        if (v.action === 'request' && !presenceMode && v.sheet_date && !dates.includes(v.sheet_date)) {
          // Older than the lookback window: still allow the explicitly chosen day.
          const day = await staysFor(db, pid, v.location_id, v.sheet_date, zone);
          if (day.length && !day.some(s => s.signature_url)) dates = [...dates, v.sheet_date].sort();
        }
        if (v.action === 'request' && !presenceMode && (v.date_from || v.date_to)) dates = dates.filter(d => (!v.date_from || d >= v.date_from) && (!v.date_to || d <= v.date_to));
        if (!dates.length) { results.push({ personnel_id: pid, status: 'skipped', reason: 'Nothing to sign', covered }); continue; }
        if (copyOnly) {
          // The link alone shows only the site; signing still needs a code on the worker's own phone. No text, no phone needed here.
          const pendC = await pendingFor(pid);
          const liveC = pendC.find(r => Date.parse(r.expires_at) > Date.now() && datesOf(r).some(d => dates.includes(d)));
          let token = liveC?.token as string | undefined, rid = liveC?.id as string | undefined, linkDates = liveC ? datesOf(liveC) : dates;
          if (!liveC) {
            const staleC = pendC.filter(r => datesOf(r).some(d => dates.includes(d))).map(r => r.id);
            if (staleC.length) await db.from('timesheet_signature_requests').update({ status: 'cancelled' }).in('id', staleC);
            const { data: row, error: ce } = await db.from('timesheet_signature_requests').insert({ personnel_id: pid, location_id: v.location_id, sheet_date: dates[0], dates, show_times: showTimes, requested_by: u.user.id, sms_status: 'copied', send_count: 0 }).select('id,token').single();
            if (ce || !row) { results.push({ personnel_id: pid, status: 'failed', reason: 'Could not create the link' }); continue; }
            token = row.token; rid = row.id;
          }
          // The record names who copied it and for which days, never the link itself.
          const { error: le2 } = await db.from('audit_logs').insert({ user_id: u.user.id, user_email: u.user.email ?? '', action_type: 'signature_link_copied', resource_type: 'timesheet_signature', resource_id: rid, success: true, metadata: { personnel_id: pid, location_id: v.location_id, location: loc.name, dates: linkDates, reused: !!liveC } });
          if (le2) console.error('timesheet-signature copy audit failed', le2.message);
          // A copied link is pasted by hand, so it always carries the scheme.
          results.push({ personnel_id: pid, status: 'link', url: `${/^https?:\/\//.test(site) ? site : `https://${site}`}/timesheet-sign/${token}`, dates: linkDates });
          continue;
        }
        const to = tenDigits(p.phone); if (!to) { results.push({ personnel_id: pid, status: 'no_phone' }); continue; }
        if (dryRun) { results.push({ personnel_id: pid, status: 'dry_run', dates, covered, body: requestMessage(loc.name, dates, `${site}/timesheet-sign/<token>`, brand) }); continue; }
        const pend = await pendingFor(pid);
        const live = pend.find(r => Date.parse(r.expires_at) > Date.now() && datesOf(r).some(d => dates.includes(d)));

        if (v.action === 'request' && live && !presenceMode) { results.push({ personnel_id: pid, status: 'already_requested', requested_at: live.last_sent_at ?? live.requested_at, send_count: live.send_count }); continue; }
        if (v.action === 'resend') {
          const prior = live ?? pend.find(r => datesOf(r).some(d => dates.includes(d)));
          if (prior) {
            // A link staff only copied was never texted, so the first real send has no wait.
            const wait = prior.send_count === 0 ? 0 : resendWaitMs(prior.last_sent_at ?? prior.requested_at);
            if (wait > 0) { results.push({ personnel_id: pid, status: 'rate_limited', retry_in_s: Math.ceil(wait / 1000) }); continue; }
            const expired = Date.parse(prior.expires_at) <= Date.now();
            // Same link while valid; a fresh token + 7-day window only when expired. 
            // Keep previously listed dates (signed ones show as done) and add any newly missing ones.
            const todo = dates; dates = [...new Set([...datesOf(prior), ...dates])].sort();
            const patch: any = { dates, sheet_date: dates[0], send_count: (prior.send_count ?? 1) + 1, last_sent_at: nowIso, last_sent_by: u.user.id, sms_status: 'sending', sms_error: null };
            if (expired) { patch.token = crypto.randomUUID(); patch.expires_at = new Date(Date.now() + 7 * 86400000).toISOString(); }
            // Supersede other pending rows that cover any of these dates so the one-pending index stays clean.
            const others = pend.filter(r => r.id !== prior.id && datesOf(r).some(d => dates.includes(d))).map(r => r.id);
            if (others.length) await db.from('timesheet_signature_requests').update({ status: 'cancelled' }).in('id', others);
            const { data: row, error: ue } = await db.from('timesheet_signature_requests').update(patch).eq('id', prior.id).eq('status', 'pending').select('id,token,send_count').single();
            if (ue || !row) { results.push({ personnel_id: pid, status: 'failed', reason: 'Request changed; refresh' }); continue; }
            const s = await sendSms(to, requestMessage(loc.name, todo, `${site}/timesheet-sign/${row.token}`, brand));
            await db.from('timesheet_signature_requests').update({ sms_status: s.sms, sms_error: s.err }).eq('id', row.id);
            await audit(p, to, row.id, todo, 'resend', s, row.send_count);
            results.push({ personnel_id: pid, status: s.sms === 'failed' ? 'failed' : 'resent', send_count: row.send_count, requested_at: nowIso, dates, reason: s.err });
            continue;
          }
        }
        // New bundled request: cancel any older pending rows touching these dates, then one row + one text.
        const stale = presenceMode ? [] : pend.filter(r => datesOf(r).some(d => dates.includes(d))).map(r => r.id);
        if (stale.length) await db.from('timesheet_signature_requests').update({ status: 'cancelled' }).in('id', stale);
        const { data: row, error: ie } = await db.from('timesheet_signature_requests').insert({ personnel_id: pid, location_id: v.location_id, sheet_date: dates[0], dates, show_times: showTimes, requested_by: u.user.id, last_sent_at: nowIso, last_sent_by: u.user.id }).select('id,token,requested_at').single();
        if (ie) { results.push({ personnel_id: pid, status: ie.code === '23505' ? 'already_requested' : 'failed' }); continue; }
        const s = await sendSms(to, requestMessage(loc.name, dates, `${site}/timesheet-sign/${row.token}`, brand));
        await db.from('timesheet_signature_requests').update({ sms_status: s.sms, sms_error: s.err }).eq('id', row.id);
        await audit(p, to, row.id, dates, 'request', s, 1);
        results.push({ personnel_id: pid, status: s.sms === 'failed' ? 'failed' : 'requested', requested_at: row.requested_at, send_count: 1, dates, covered, reason: s.err });
      }
      return json({ results });
    }

    const { data: r, error: re } = await db.from('timesheet_signature_requests').select('id,personnel_id,location_id,sheet_date,dates,status,expires_at,show_times').eq('token', v.token).maybeSingle(); if (re) throw re;
    if (r && (r.status === 'cancelled' || Date.parse(r.expires_at) <= Date.now())) {
      // Replaced/expired link: hand the same person their newest live link for this location (prefer overlapping dates).
      const { data: live } = await db.from('timesheet_signature_requests').select('token,dates,sheet_date').eq('personnel_id', r.personnel_id).eq('location_id', r.location_id).eq('status', 'pending').gt('expires_at', new Date().toISOString()).order('requested_at', { ascending: false });
      const mine = new Set(datesOf(r));
      const next = (live ?? []).find((x: any) => datesOf(x).some(d => mine.has(d))) ?? (live ?? [])[0];
      console.log('timesheet-signature inactive link', { request_id: r.id, status: r.status, action: v.action, replaced: !!next });
      if (next) return json({ replaced: true, error: 'Link replaced', next_token: next.token });
      return json({ error: 'Inactive link' }, 403);
    }
    if (!r) return json({ error: 'Inactive link' }, 403);
    const [{ data: loc }, { data: p }] = await Promise.all([
      db.from('project_locations').select('name,timezone,worker_brand_name').eq('id', r.location_id).single(),
      db.from('personnel').select('first_name,last_name').eq('id', r.personnel_id).single(),
    ]);
    const zone = loc?.timezone || 'America/Chicago';
    const list = datesOf(r);
    // The link alone shows only the site and the week. Names, days, hours and signing need a code-verified device.
    const link = await resolveLink(db, 'timesheet', v.token);
    const verified = !!link && await deviceOk(db, link.contacts, v.devices, 'timesheet');
    if (!verified) {
      const first = new Date(`${list[0]}T12:00:00Z`); first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
      const lock = { ...lockedInfo(link?.contacts ?? []), location: loc?.name, brand: (loc?.worker_brand_name ?? '').trim() || null, week_of: first.toISOString().slice(0, 10) };
      return v.action === 'info' ? json(lock) : json({ error: 'Verify this phone first', ...lock }, 403);
    }
    const evidence = { method: 'code_verified_device', link: 'timesheet', at: new Date().toISOString() };
    const { data: presRows } = await db.from('timesheet_presence_signatures').select('sign_date').eq('personnel_id', r.personnel_id).eq('location_id', r.location_id).in('sign_date', list);
    const presSet = new Set((presRows ?? []).map((x: any) => x.sign_date));
    const days = await Promise.all(list.map(async d => { const stays = await staysFor(db, r.personnel_id, r.location_id, d, zone); return { date: d, stays, signed: stays.some(s => s.signature_url) || presSet.has(d) }; }));
    const markIfDone = async (extra?: string) => {
      if (days.every(d => d.signed || d.date === extra)) await db.from('timesheet_signature_requests').update({ status: 'signed', signed_at: new Date().toISOString() }).eq('id', r.id).eq('status', 'pending');
    };
    if (v.action === 'info') {
      await markIfDone();
      const timed = r.show_times !== false;
      const brand = (loc?.worker_brand_name ?? '').trim() || null;
      // Day-only requests never return in/out times to the page.
      const st = (d: any) => timed ? d.stays.map((s: any) => ({ in: hm(s.in_at, zone), out: hm(s.out_at, zone) })) : [];
      return json({ name: `${p?.first_name ?? ''} ${p?.last_name ?? ''}`.trim(), location: loc?.name, brand, show_times: timed, date: list[0], signed: days.every(d => d.signed), days: days.map(d => ({ date: d.date, signed: d.signed, stays: st(d) })), stays: days[0] ? st(days[0]) : [] });
    }

    const target = v.date ?? days.find(d => !d.signed)?.date;
    const day = days.find(d => d.date === target); if (!day) return json({ error: 'Date not on this link' }, 400);
    if (day.signed) { await markIfDone(); return json({ ok: true, date: day.date }); }
    const first = day.stays[0];
    if (!first && r.show_times !== false) return json({ error: 'No entry for that day' }, 409);
    const b64 = v.signature_png_base64.replace(/^data:image\/png;base64,/, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return json({ error: 'Signature required' }, 400);
    let bytes: Uint8Array; try { bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch { return json({ error: 'Invalid signature' }, 400); }
    if (!validSignaturePng(bytes)) return json({ error: 'Invalid PNG' }, 400);
    if (!first) {
      // Presence-only attestation: signature lives on its own row; never creates attendance or times.
      const ppath = `field-signatures/${r.personnel_id}/presence-${r.location_id}-${day.date}.png`;
      const { error: pue } = await db.storage.from('project-documents').upload(ppath, bytes, { contentType: 'image/png', upsert: false });
      if (pue) { const { data: ex } = await db.storage.from('project-documents').download(ppath); if (!ex) return json({ error: 'Could not save signature' }, 409); }
      const { error: pe } = await db.from('timesheet_presence_signatures').insert({ request_id: r.id, personnel_id: r.personnel_id, location_id: r.location_id, sign_date: day.date, signature_path: ppath, evidence });
      if (pe && pe.code !== '23505') throw pe;
      await markIfDone(day.date);
      console.log('timesheet-signature signed', { request_id: r.id, date: day.date, mode: 'presence' });
      return json({ ok: true, date: day.date });
    }
    const path = `field-signatures/${r.personnel_id}/${first.visit_personnel_id}.png`;
    const { error: ue } = await db.storage.from('project-documents').upload(path, bytes, { contentType: 'image/png', upsert: false });
    if (ue) { const { data: ex } = await db.storage.from('project-documents').download(path); if (!ex) return json({ error: 'Could not save signature' }, 409); }
    const now = new Date().toISOString();
    const { error: we } = await db.from('visit_personnel').update({ signature_url: path, signed_at: now, signature_evidence: evidence }).eq('id', first.visit_personnel_id).is('signature_url', null); if (we) throw we;
    if (list.length === 1) await db.from('timesheet_signature_requests').update({ visit_personnel_id: first.visit_personnel_id }).eq('id', r.id);
    await markIfDone(day.date);
    console.log('timesheet-signature signed', { request_id: r.id, date: day.date, mode: 'timed' });
    return json({ ok: true, date: day.date });
  } catch (e) { console.error('timesheet-signature failed', e instanceof Error ? e.message : e); return json({ error: 'Signature service unavailable' }, 500); }
});
