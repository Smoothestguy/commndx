import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { ProfilePatch, cleanPatch } from '../_shared/profilePatch.ts';
import { z } from 'npm:zod@3';
import { service, json } from '../_shared/signinJobs.ts';
import { mayAttributeAgency } from '../_shared/agencyRules.ts';
import { DEVICE_TTL_DAYS, normPhone, randomToken, sha256Hex } from '../_shared/applyShortcuts.ts';
import { placeholderEmail } from '../_shared/noEmail.ts';
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('submit'), agency_token: z.string().uuid().optional(), posting_token: z.string().min(16).max(200).optional(), posting_id: z.string().uuid(), applicant: z.object({ first_name: z.string().trim().min(1).max(100), last_name: z.string().trim().min(1).max(100), email: z.string().trim().toLowerCase().max(255).optional().default('').refine((e) => e === '' || z.string().email().safeParse(e).success), phone: z.string().max(40), address: z.string().max(500).optional(), city: z.string().max(100).optional(), state: z.string().max(100).optional(), home_zip: z.string().max(20).optional(), photo_url: z.string().max(2000).optional() }), answers: z.record(z.unknown()), geo: z.object({ lat: z.number().min(-90).max(90).nullable(), lng: z.number().min(-180).max(180).nullable(), accuracy: z.number().min(0).nullable(), source: z.enum(['device','ip_fallback']).nullable(), capturedAt: z.string().nullable(), error: z.string().nullable() }).optional(), clientSubmittedAt: z.string().datetime().optional(), userAgent: z.string().max(1000).optional(), smsConsent: z.boolean().optional(), smsConsentPhone: z.string().max(40).optional(), smsConsentTextVersion: z.string().max(100).optional(), verification: z.object({ proof_id: z.string().uuid().optional(), skip: z.boolean().optional() }).optional(), attribution: z.object({ src: z.string().max(40).optional(), ref: z.string().max(20).optional() }).optional(), profile_update: ProfilePatch.optional(), invite_code: z.string().regex(/^[A-Za-z0-9]{8}$/).optional(), shared_invite_code: z.string().regex(/^[A-Za-z0-9]{8}$/).optional() }),
  z.object({ action: z.literal('quick'), agency_token: z.string().uuid(), token: z.string().min(1).max(200), phone: z.string().max(40).nullable(), email: z.string().trim().toLowerCase().email().max(255).nullable() }),
]);
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const raw = await req.text(); if (raw.length > 300000) return json({ error: 'Application too large' }, 400);
    const parsed = schema.safeParse(JSON.parse(raw)); if (!parsed.success) return json({ error: 'Invalid application' }, 400);
    const v = parsed.data, db = service();
    let vendor: {id:string}|null = null;
    if (v.agency_token) { const result = await db.from('vendors').select('id').eq('signup_token',v.agency_token).eq('status','active').maybeSingle(); if(result.error)throw result.error; vendor=result.data; if(!vendor)return json({error:'Agency link unavailable'},403); }
    if (v.action === 'quick') {
      if(!vendor)return json({error:'Agency link unavailable'},403);
      // Invite token is proof of this applicant relationship; never accept an arbitrary applicant ID.
      const { data: invite, error: ie } = await db.rpc('get_quick_apply_invite', { _token: v.token }); if (ie) throw ie;
      if (!invite?.valid || !invite?.applicant?.id || invite.used) return json({ error: 'Invite unavailable' }, 403);
      const { data: result, error: qe } = await db.rpc('confirm_quick_apply', { _token: v.token, _phone: v.phone, _email: v.email }); if (qe) throw qe;
      if (result?.success) { const current=await db.from('applicants').select('vendor_id').eq('id',invite.applicant.id).single();if(current.error)throw current.error;if(mayAttributeAgency(current.data.vendor_id,'invite')){const {error}=await db.from('applicants').update({ vendor_id: vendor.id }).eq('id', invite.applicant.id).is('vendor_id',null);if(error)throw error;} }
      return json(result);
    }
    if(!vendor&&!v.posting_token)return json({error:'Posting link required'},403);
    let postingQuery=db.from('job_postings').select('id').eq('id',v.posting_id).eq('is_open',true); if(!vendor)postingQuery=postingQuery.eq('public_token',v.posting_token);
    const { data: posting, error: pe } = await postingQuery.maybeSingle();if(pe)throw pe;if(!posting)return json({error:'Posting unavailable'},403);
    // Email is optional on the form. Every applicant record needs one, so a clearly marked stand-in is stored
    // until a real address is given. A known phone keeps the email already on file, but only with a verified
    // code proof for that phone; without one the normal "confirm it's you" step runs.
    let email=v.applicant.email;
    if(!email){
      const ph=normPhone(v.applicant.phone); if(!ph)return json({error:'Invalid application'},400);
      email=placeholderEmail(ph);
      const known=await db.from('applicants').select('email').eq('phone',ph).is('merged_into_id',null).neq('status','archived').order('created_at').limit(1); if(known.error)throw known.error;
      if(known.data?.length){
        const proof=v.verification?.proof_id?await db.rpc('check_contact_proof',{p_proof:v.verification.proof_id,p_type:'phone',p_contact:ph,p_purpose:'apply'}):null;
        if(proof&&!proof.error&&proof.data===true)email=known.data[0].email;
        else if(!v.verification?.skip)return json({status:'verification_required',channel:'sms'});
      }
    }
    // Personal invite link: good for one submission, only for the posting and the phone it was texted to. It is
    // reserved before the application is saved and released again if saving fails. Any other code is ignored.
    let invite:{id:string;source:string}|null=null;
    if(v.invite_code&&!vendor){
      const link=await db.from('candidate_invite_links').select('id,phone,source,status,expires_at,job_posting_id').eq('code_hash',await sha256Hex(v.invite_code)).maybeSingle();
      const l=link.data;
      if(l&&l.status==='sent'&&l.job_posting_id===posting.id&&l.phone===normPhone(v.applicant.phone)&&new Date(l.expires_at).getTime()>Date.now()){
        const taken=await db.from('candidate_invite_links').update({used_at:new Date().toISOString()}).eq('id',l.id).is('used_at',null).select('id').maybeSingle();
        if(taken.error)throw taken.error;
        if(!taken.data)return json({status:'invite_used'});
        invite={id:l.id,source:l.source};
      }
    }
    // Someone else's personal invite that was shared with this applicant ("Not me / apply as someone else"): a
    // referral from the person it was sent to. Only the link is looked up; nothing about that person is returned.
    let shared:{id:string;personnel_id:string|null;applicant_id:string|null;phone:string}|null=null;
    if(v.shared_invite_code&&!vendor&&!invite){
      const link=await db.from('candidate_invite_links').select('id,phone,status,job_posting_id,personnel_id,applicant_id').eq('code_hash',await sha256Hex(v.shared_invite_code)).maybeSingle();
      const l=link.data;
      if(l&&l.status==='sent'&&l.job_posting_id===posting.id&&l.phone!==normPhone(v.applicant.phone))shared=l;
    }
    const release=async()=>{ if(invite){ const r=await db.from('candidate_invite_links').update({used_at:null}).eq('id',invite.id).is('application_id',null); if(r.error)console.error('Invite release failed',r.error.code); } };
    const {data:receipt,error}=await db.rpc('submit_public_application',{p_posting:posting.id,p_applicant:{...v.applicant,email},p_submission:{...v,invite_code:undefined,shared_invite_code:undefined},p_vendor:vendor?.id??null});
    if(error||!receipt?.id){ await release(); if(error)throw error; }
    else if(invite){ const done=await db.from('candidate_invite_links').update({application_id:receipt.id}).eq('id',invite.id); if(done.error)console.error('Invite link not closed',done.error.code); }
    // Where the applicant came from (first touch wins) and who referred them. Never blocks the submission.
    if(receipt?.id){ const at=await db.rpc('apply_application_attribution',{p_application:receipt.id,p_src:invite?.source??(shared?'shared_invite':null)??v.attribution?.src??null,p_ref:v.attribution?.ref??null,p_agency:!!vendor}); if(at.error)console.error('Attribution skipped',at.error.code); }
    if(receipt?.id&&shared){ try { const row=await db.from('applications').select('applicant_id,referrer_personnel_id,referrer_applicant_id').eq('id',receipt.id).maybeSingle(); const self=row.data?.applicant_id===shared.applicant_id; let own=false; if(shared.personnel_id&&row.data?.applicant_id){ const p=await db.from('personnel').select('applicant_id').eq('id',shared.personnel_id).maybeSingle(); own=p.data?.applicant_id===row.data.applicant_id; } if(row.data&&!self&&!own&&!row.data.referrer_personnel_id&&!row.data.referrer_applicant_id){ const u=await db.from('applications').update({shared_invite_link_id:shared.id,referrer_personnel_id:shared.personnel_id,referrer_applicant_id:shared.applicant_id}).eq('id',receipt.id); if(u.error)console.error('Shared invite referral skipped',u.error.code); } } catch(e){ console.error('Shared invite referral skipped',(e as {code?:string})?.code); } }
    // "Finish your profile" answers and the Terms acceptance ride along with the application; they are saved for
    // the applicant this submission resolved to (never an id from the browser) and never block the submission.
    if(receipt?.id&&v.profile_update){ try { const row=await db.from('applications').select('applicant_id').eq('id',receipt.id).maybeSingle(); if(row.data?.applicant_id){ const saved=await db.rpc('save_profile_update',{p_type:'applicant',p_id:row.data.applicant_id,p_patch:cleanPatch(v.profile_update,Deno.env.get('SUPABASE_URL')??''),p_posting_id:posting.id}); if(saved.error)console.error('Profile update skipped',saved.error.code); } } catch(e){ console.error('Profile update skipped',(e as {code?:string})?.code); } }
    if(receipt?.id){ try { const device=await mintDevice(db,receipt,v.verification); if(device)return json({...receipt,...device}); } catch(e){ console.error('Device token mint skipped',(e as {code?:string})?.code); } }
    return json(receipt);
  } catch (error) { console.error('Application submit failed', {code:(error as {code?:string})?.code}); return json({ error: 'Application could not be submitted' }, 500); }
});

// Remember a device only when identity is trustworthy: a brand-new applicant, or a verified proof for this
// applicant's own phone/email used in this session. The skip/unverified path never mints. Raw token returned once.
// deno-lint-ignore no-explicit-any
async function mintDevice(db:any,receipt:{id:string;agency_retained?:boolean},verification?:{proof_id?:string;skip?:boolean}){
  if(verification?.skip)return null;
  const app=await db.from('applications').select('applicant_id').eq('id',receipt.id).single();if(app.error)throw app.error;
  const a=await db.from('applicants').select('id,first_name,last_name,email,phone,merged_into_id').eq('id',app.data.applicant_id).single();if(a.error)throw a.error;
  const phone=normPhone(a.data.phone);if(!phone||a.data.merged_into_id)return null;
  let trusted=receipt.agency_retained===false;
  if(!trusted&&verification?.proof_id){
    const p=await db.from('contact_verification_codes').select('contact_type,contact,verified_at').eq('id',verification.proof_id).eq('purpose','apply').maybeSingle();if(p.error)throw p.error;
    const fresh=p.data?.verified_at&&Date.now()-new Date(p.data.verified_at).getTime()<30*60_000;
    trusted=!!fresh&&(p.data.contact_type==='phone'?p.data.contact===phone:p.data.contact===String(a.data.email??'').trim().toLowerCase());
  }
  if(!trusted)return null;
  const raw=randomToken(32);
  const ins=await db.from('applicant_device_tokens').insert({applicant_id:a.data.id,token_hash:await sha256Hex(raw),expires_at:new Date(Date.now()+DEVICE_TTL_DAYS*86400_000).toISOString()});if(ins.error)throw ins.error;
  return {device_token:raw,device_label:`${String(a.data.first_name??'').trim()} ${String(a.data.last_name??'').trim().charAt(0).toUpperCase()}.`.trim()};
}
