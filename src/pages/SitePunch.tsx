import { ScheduledPunchNote } from '@/components/signin/ScheduledPunchNote';
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams,useSearchParams } from "react-router-dom";
import { localStamp } from "../../supabase/functions/_shared/locationTime";
import { supabase } from "@/integrations/supabase/client";
import { ForceDarkTheme } from "@/components/ForceDarkTheme";
import { Button } from "@/components/ui/button";
import { saveCommittedSignature } from "@/lib/punchSignatureSave";
import { AlertCircle, CheckCircle2, Loader2, MapPin, WifiOff } from "lucide-react";
import { clearPunch, isNetworkError, readPunch, savePunch, withPunchLock, type PunchIntent } from "@/lib/punchQueue";
import { Textarea } from "@/components/ui/textarea";
import { registerPunchOffline } from "@/lib/punchOffline";
import { SignaturePad } from '@/components/documents/SignaturePad';
import { LateCheckIn } from '@/components/signin/LateCheckIn';
import { EarlyCheckIn } from '@/components/signin/EarlyCheckIn';
import { ShiftExtensionRequest } from '@/components/signin/ShiftExtensionRequest';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { agencyLogo } from '@/lib/agencyPortal';
import { LangSwitcher, usePublicLang } from '@/lib/publicLang';
import { createSitePunchDemo, type SitePunchDemo } from '@/lib/sitePunchDemo';
import { isLocked, punchDevices, type LinkLock } from '@/lib/linkGate';
import { LinkGate } from '@/components/link/LinkGate';
import { CompanyTextLink } from '@/components/contact/TextUs';

export function SitePunchDemoPage() {
  const [adapter] = useState(() => createSitePunchDemo());
  return <SitePunch demo={adapter} />;
}

type Info = { valid: boolean; reason?: string; first_name?: string; location_name?: string; address?: string | null; report_at?: string | null; on_site_since?: string | null; timezone?: string; shift_start?: string; shift_end?: string; timezone_missing?: boolean; agency_name?: string | null; agency_logo_url?: string | null };
type Done = { action: "in" | "out"; at: string; geo: boolean; offsite: boolean; early?: boolean; lateMinutes?: number } | null;
type Rejection = { reason: string; distance_m?: number; radius_m?: number; in_at?: string; out_at?: string; timezone?: string; shift_start?: string; early_minutes?: number; minutes_late?: number; grace_minutes?: number };
const sigKey = (token: string) => `site-punch-sig:${token}`;
const infoKey = (token: string) => `site-punch-info:${token}`;
function cachedInfo(token: string): Info | null {
  try { return JSON.parse(localStorage.getItem(infoKey(token)) ?? "null"); } catch { return null; }
}
function getPos(): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    const t = setTimeout(() => resolve(null), 8000);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(t); resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); },
      () => { clearTimeout(t); resolve(null); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  });
}

export default function SitePunch({ demo }: { demo?: SitePunchDemo } = {}) {
  const { token } = useParams<{ token: string }>();
  const [search]=useSearchParams();
  const openedToken=useRef<string|null>(null);
  useEffect(()=>{if(demo||!token||openedToken.current===token)return;openedToken.current=token;const id=crypto.randomUUID();void getPos().then(pos=>supabase.rpc('record_punch_link_open',{p_token:token,p_id:id,p_lat:pos?.lat??undefined,p_lng:pos?.lng??undefined,p_accuracy:pos?.accuracy??undefined})).catch(()=>{});},[token,demo]);
  const { tr, lang } = usePublicLang();
  const trRef = useRef(tr); trRef.current = tr;
  const [info, setInfo] = useState<Info | null>(() => demo ? demo.info : token ? cachedInfo(token) : null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done>(null);
  const [pending, setPending] = useState<PunchIntent | null>(() => !demo && token ? readPunch(token) : null);
  const [error, setError] = useState<string | null>(null);
  const [logoFailed,setLogoFailed]=useState(false);
  // After clock-out, a worker who opted in to travel pay gets a link to their own arrival page for the return trip.
  const [returnPath, setReturnPath] = useState<string | null>(null);
  useEffect(() => {
    if (demo || !token || done?.action !== "out" || !navigator.onLine) { setReturnPath(null); return; }
    let stop = false;
    supabase.functions.invoke('site-punch-history', { body: { token, at: done.at, devices: punchDevices() } })
      .then(({ data }) => { if (!stop && typeof data?.return_path === 'string' && data.return_path.startsWith('/arrive/')) setReturnPath(data.return_path); }).catch(() => undefined);
    return () => { stop = true; };
  }, [done, token, demo]);
  const tapping = useRef(false);
  const blocked = useRef(false);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  // This link is remembered on another phone: a texted code is needed before a name shows or a punch is accepted.
  const [lock, setLock] = useState<LinkLock | null>(null);
  const [reload, setReload] = useState(0);
  const [overriding, setOverriding] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [signing,setSigning]=useState<PunchIntent|null>(null);
  const [sigNote,setSigNote]=useState(false);
  const runSigSave=useCallback((c:{token:string;at:string;signatureBase64?:string})=>saveCommittedSignature({online:()=>navigator.onLine,
    isSigned:async()=>{const {data,error}=await supabase.functions.invoke('punch-signature',{body:{action:'status',devices:punchDevices(),token:c.token,at:c.at}});if(error)throw error;return !!data?.signed;},
    save:async()=>{const {data,error}=await supabase.functions.invoke('punch-signature',{body:{action:'save',devices:punchDevices(),token:c.token,at:c.at,signature_png_base64:c.signatureBase64}});if(error)throw error;return !!data?.ok;}}),[]);
  useEffect(()=>{if(demo||!token)return;let stop=false;const retry=async()=>{let item:{token:string;at:string;signatureBase64?:string}|null=null;try{item=JSON.parse(localStorage.getItem(sigKey(token))??'null');}catch{item=null;}if(!item){setSigNote(false);return;}setSigNote(true);if(await runSigSave(item)==='signed'&&!stop){localStorage.removeItem(sigKey(token));setSigNote(false);}};void retry();const id=setInterval(()=>{void retry();},30_000);return()=>{stop=true;clearInterval(id);};},[token,runSigSave,demo]);
  const prepare=async(intent:PunchIntent)=>{if(!navigator.onLine){setSigning(intent);return false;}const {data,error}=await supabase.functions.invoke('punch-signature',{body:{action:'prepare',devices:punchDevices(),token:intent.token,at:intent.at,lat:intent.lat,lng:intent.lng,override_reason:intent.overrideReason}});if(error)throw new Error(error instanceof FunctionsHttpError?await error.context.text():error.message);if(!data.ok){savePunch(intent);setPending(intent);blocked.current=true;if(isLocked(data))setLock(data);else setRejection(data);return false;}if(!data.has_signature&&!intent.signatureBase64){setSigning(intent);return false;}return true;};

  const updateInfo = useCallback((value: Info) => {
    setInfo(value);
    if (!demo && token) { try { localStorage.setItem(infoKey(token), JSON.stringify(value)); } catch { /* Punch storage errors are handled separately. */ } }
  }, [token,demo]);

  const confirm = useCallback((intent: PunchIntent, action: "in" | "out") => {
    if (!demo) clearPunch(intent.token);
    setPending(null); setError(null);
    setRejection(null);
    setDone({ action, at: intent.effectiveAt || intent.at, geo: intent.lat != null && intent.lng != null, offsite: !!intent.overrideReason, early: intent.earlyFlagged, lateMinutes: intent.lateMinutes });
    setInfo((i) => {
      const next = i ? { ...i, on_site_since: action === "in" ? intent.effectiveAt || intent.at : null } : i;
      if (!demo && next) { try { localStorage.setItem(infoKey(intent.token), JSON.stringify(next)); } catch { /* Best effort info cache. */ } }
      return next;
    });
  }, [demo]);

  const flush = useCallback(async () => {
    if (demo || !token || !navigator.onLine || blocked.current) return;
    await withPunchLock(token, async () => {
      const intent = readPunch(token);
      if (!intent) { setPending(null); return; }
      setBusy(true);
      try {
        const finish=async(current:PunchIntent)=>{if(current.action==='in'){const committed={...current,committed:true};savePunch(committed);setPending(committed);const outcome=await runSigSave(current);if(outcome==='offline')return;if(outcome==='uploading'){try{localStorage.setItem(sigKey(current.token),JSON.stringify({token:current.token,at:current.at,signatureBase64:current.signatureBase64}));}catch{/* best effort */}setSigNote(true);}else setSigNote(false);}confirm(current,current.action);};
        if(intent.committed){await finish(intent);return;}
        // A response can be lost after the toggle committed. Check server state before retrying.
        if (intent.tries > 0) {
          const { data, error } = await supabase.rpc("get_site_checkin_info", { p_token: token, p_devices: punchDevices() });
          if (error) { if (!isNetworkError(error)) setError("Could not verify the saved punch. / No se pudo verificar el registro guardado."); return; }
          const current = data as unknown as Info;
          if (isLocked(current)) { blocked.current = true; setLock(current); return; }
          if (current?.valid && ((intent.action === "in" && current.on_site_since && Date.parse(current.on_site_since) >= Date.parse(intent.at) - 1000) || (intent.action === "out" && !current.on_site_since))) {
            await finish({...intent,effectiveAt:intent.action==='in'?current.on_site_since||intent.at:intent.at}); return;
          }
          if (!current?.valid || (intent.action === "in" && current.on_site_since) || (intent.action === "out" && current.on_site_since && Date.parse(current.on_site_since) > Date.parse(intent.at))) {
            blocked.current = true;
            setError("Your site status changed. Text the office before retrying. / Tu estado cambió. Escribe a la oficina antes de reintentar.");
            return;
          }
        }
        if(intent.action==='in'&&!intent.signatureBase64){
          const {data:preflight,error:preflightError}=await supabase.functions.invoke('punch-signature',{body:{action:'prepare',devices:punchDevices(),token:intent.token,at:intent.at,lat:intent.lat,lng:intent.lng,override_reason:intent.overrideReason}});
          if(preflightError){setError('Could not verify the saved signature. Keep this page open to retry.');return;}
          if(!preflight?.ok){blocked.current=true;if(isLocked(preflight))setLock(preflight);else setRejection(preflight);return;}
          if(!preflight.has_signature){setSigning(intent);return;}
        }
        const attempt = { ...intent, tries: intent.tries + 1 };
        savePunch(attempt); setPending(attempt);
        const { data, error } = await supabase.rpc("site_punch", {
          p_token: token, p_lat: intent.lat ?? undefined, p_lng: intent.lng ?? undefined, p_at: intent.at, p_accuracy: intent.accuracy ?? undefined, p_override_reason: intent.overrideReason, p_early_reason: intent.earlyReason, p_late_reason: intent.lateReason, p_devices: punchDevices(),
        });
        if (error) {
          if (!isNetworkError(error)) { blocked.current = true; setError("Punch not accepted — text the office. Your saved punch is kept. / Registro no aceptado; escribe a la oficina. Se conserva el registro."); }
          return;
        }
        const result = data as ({ ok?: boolean; action?: "in" | "out"; at?: string; early_flagged?: boolean; late_minutes?: number; minutes_late?: number } & Rejection) | null;
        if (!result?.ok || !result.action) {
          blocked.current = true;
          // The saved punch (with its original time) is kept and sent right after the code is entered.
          if (isLocked(result)) { setLock(result); setError(null); savePunch({ ...intent, tries: 0 }); return; }
          if (result && ['out_of_range', 'no_gps', 'already_signed_today', 'before_shift', 'late'].includes(result.reason)) {
            setRejection(result); setError(null); savePunch({ ...intent, tries: 0 });
            if (result.reason === 'already_signed_today') {
              clearPunch(token); setPending(null);
              const { data: history, error: historyError } = await supabase.functions.invoke('site-punch-history', { body: { token, at: intent.at, devices: punchDevices() } });
              if (!historyError && history) setRejection({ ...result, ...history });
            }
            return;
          }
          setError("Punch not accepted — text the office. Your saved punch is kept. / Registro no aceptado; escribe a la oficina. Se conserva el registro.");
          return;
        }
        await finish({...intent,action:result.action,effectiveAt:result.at,earlyFlagged:result.early_flagged,lateMinutes:result.late_minutes??result.minutes_late});
      } catch (e) {
        if (!isNetworkError(e)) setError(trRef.current("Could not send the saved punch.", "No se pudo enviar el registro guardado."));
      } finally { setBusy(false); }
    });
  }, [token, confirm, demo]);

  useEffect(() => {
    if (demo) return;
    void registerPunchOffline().catch(() => {});
    blocked.current = false; setLock(null);
    if (!token) { setInfo({ valid: false }); return; }
    setInfo(cachedInfo(token)); setPending(readPunch(token)); setDone(null);
    let active = true;
    const load = async () => {
      if (!navigator.onLine) return;
      const { data, error } = await supabase.rpc("get_site_checkin_info", { p_token: token, p_devices: punchDevices() });
      if (!active) return;
      if (!error && data) { const value=data as unknown as Info; if(isLocked(value)){try{localStorage.removeItem(infoKey(token));}catch{/* nothing cached */}setLock(value);setInfo({...value,valid:false});return;} setLock(null); if(value.valid){const {data:shift}=await supabase.functions.invoke('shift-discipline',{body:{action:'info',token}});if(active)updateInfo({...value,timezone:shift?.timezone || value.timezone,shift_start:shift?.shift_start,shift_end:shift?.shift_end,timezone_missing:shift?.timezone_missing});}else updateInfo(value); }
      else if (!isNetworkError(error)) updateInfo({ valid: false });
    };
    void load().then(flush);
    const online = () => { void flush().then(load); };
    const storage = (e: StorageEvent) => { if (e.key === `site-punch-pending:${token}`) { setPending(readPunch(token)); void load(); } };
    window.addEventListener("online", online);
    window.addEventListener("storage", storage);
    const interval = setInterval(() => { void flush(); }, 60_000);
    return () => { active = false; clearInterval(interval); window.removeEventListener("online", online); window.removeEventListener("storage", storage); };
  }, [token, flush, updateInfo, demo, reload]);

  const punch = async () => {
    if (demo) {
      if (busy || tapping.current) return;
      const intent = demo.intent(info?.on_site_since ? 'out' : 'in');
      if (intent.action === 'out') confirm(intent, 'out');
      else if (search.get('late') === '1' || search.get('early') === '1') setRejection(demo.rejection(search.get('late') === '1' ? 'late' : 'early'));
      else setSigning(intent);
      return;
    }
    if (!token || busy || tapping.current || readPunch(token)) return;
    tapping.current = true; setBusy(true); setError(null);
    const at = new Date().toISOString(); // Tap time, before GPS wait or any network work.
    try {
      const pos = await getPos();
      if (readPunch(token)) { setPending(readPunch(token)); return; }
      const intent: PunchIntent = { token, lat: pos?.lat ?? null, lng: pos?.lng ?? null, accuracy: pos?.accuracy ?? null, at, tries: 0, action: info?.on_site_since ? "out" : "in" };
      if(intent.action==='in'&&!await prepare(intent))return;
      savePunch(intent); setPending(intent); // Write ahead: reloads cannot lose an in-flight punch.
      await flush();
    } catch {
      setError(tr("This phone couldn't save your punch. Keep this page open and try in coverage, or text the office.", "No se pudo guardar; intenta con señal o escribe a la oficina."));
    } finally { tapping.current = false; setBusy(false); }
  };
  const override = async () => {
    if (!token || !overrideReason.trim() || busy) return;
    const intent = readPunch(token); if (!intent) return;
    const next={ ...intent, overrideReason: overrideReason.trim(), tries: 0 };
    blocked.current = false; setRejection(null); setOverriding(false);
    try{if(!await prepare(next))return;savePunch(next);await flush();}catch(e){setError(e instanceof Error?e.message:'Check-in unavailable');}
  };
  const t = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: rejection?.timezone || info?.timezone || 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).replace(':','');
  const onSite = !!info?.on_site_since;
  const mapsHref = info?.address ? `https://maps.google.com/?q=${encodeURIComponent(info.address)}` : null;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-5">
      <ForceDarkTheme /><LangSwitcher />
      {demo && <p className="absolute top-4 left-5 text-xs text-muted-foreground max-w-[calc(100%-8rem)]">{tr('DEMO — nothing is saved', 'DEMO — no se guarda nada')}</p>}
      {signing ? <div className="w-full max-w-md landscape:max-w-none min-h-[85dvh]"><SignaturePad name={info?.first_name||'You'} required description={tr("Sign to check in", "Firma para registrar tu entrada")} saving={busy} onSkip={()=>{}} onSave={async blob=>{const intent=signing;if(demo){setSigning(null);confirm(intent,'in');return;}setBusy(true);try{const base64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});savePunch({...intent,signatureBase64:base64});setSigning(null);setPending(readPunch(intent.token));blocked.current=false;await flush();}catch{setError(tr('Could not save your signature. Please try again.', 'No se pudo guardar tu firma. Intenta otra vez.'));}finally{setBusy(false);}}}/></div> : <div className="w-full max-w-md text-center space-y-6">
        {info?.valid&&info.agency_name?<div className="space-y-2">{agencyLogo.parse(info.agency_logo_url)&&!logoFailed?<img src={agencyLogo.parse(info.agency_logo_url)||undefined} alt={`${info.agency_name} logo`} referrerPolicy="no-referrer" onError={()=>setLogoFailed(true)} className="max-h-12 max-w-56 object-contain mx-auto"/>:<p className="text-xl font-semibold">{info.agency_name}</p>}<p className="text-xs text-muted-foreground">{tr("for Fairfield Response Group", "para Fairfield Response Group")}</p></div>:<p className="text-sm uppercase tracking-widest text-muted-foreground">Fairfield Response Group</p>}
        {lock && token && <div className="space-y-4 rounded-md border p-5 text-left" data-testid="punch-device-gate">
          <h1 className="text-2xl font-bold">{tr('Verify this phone', 'Verifica este teléfono')}</h1>
          {info?.location_name && <p className="text-lg font-semibold">{info.location_name}</p>}
          <p className="text-muted-foreground">{tr('This check-in link is already set up on another phone. Enter the code we send you to use it here.', 'Este enlace de registro ya está configurado en otro teléfono. Ingresa el código que te enviamos para usarlo aquí.')}</p>
          {pending && <p role="status" className="text-warning">{tr('Your punch is saved and will send after the code.', 'Tu registro está guardado y se enviará después del código.')} {t(pending.at)}</p>}
          <LinkGate kind="punch" token={token} lang={lang} lock={lock} onVerified={() => { setLock(null); setInfo(null); setReload(n => n + 1); }} />
        </div>}
        {pending && !rejection && !lock && <div role="status" className="border-2 border-warning bg-warning/15 text-warning rounded-md p-5 space-y-3">
          {(!navigator.onLine||error)?<WifiOff className="h-12 w-12 mx-auto" />:<Loader2 className="h-12 w-12 mx-auto animate-spin" />}
          <h1 className="text-2xl font-bold">{error&&!pending.committed?tr('Punch not accepted — saved for review','Registro no aceptado — guardado para revisión'):navigator.onLine?tr('Saving…','Guardando…'):tr('No signal — punch saved','Sin señal — registro guardado')} {t(pending.at)}</h1>
          <p className="text-lg">{error?tr('Keep this page open and text the office.','Mantén esta página abierta y escribe a la oficina.'):navigator.onLine?tr('Keep this page open for a moment.','Mantén esta página abierta un momento.'):tr("It will send automatically when you're back in coverage. Keep this page open or revisit the link.","Se enviará al volver la señal. Mantén esta página abierta o vuelve a abrir el enlace.")}</p>
          {busy && <Loader2 className="h-5 w-5 animate-spin mx-auto" />}
        </div>}
        {!info && !pending && <><Loader2 className="h-10 w-10 animate-spin mx-auto" /><p className="text-muted-foreground">{tr('Waiting for signal…', 'Esperando señal…')}</p></>}
        {info && !info.valid && !pending && !lock && <div className="space-y-3">
          <AlertCircle className="h-14 w-14 mx-auto text-destructive" />
          <h1 className="text-3xl font-bold">{tr("This link isn't active", "Este enlace no está activo")}</h1>
          <p className="text-lg text-muted-foreground">{tr("Please text the office:", "Escribe a la oficina:")} <CompanyTextLink className="underline" /></p>
        </div>}
        {info?.valid && !pending && !rejection && <>
          <ScheduledPunchNote start={info.shift_start} end={info.shift_end} zone={info.timezone} missingTimezone={info.timezone_missing} />
          {done ? <div className="space-y-2">
            <CheckCircle2 className="h-16 w-16 mx-auto text-success" />
            <h1 className="text-3xl font-bold">{done.action === "in" ? tr("Checked in", "Entrada registrada") : tr("Checked out", "Salida registrada")} {t(done.at)} ✓</h1>
            <p className="text-xl">{info.location_name}</p>
            <p className="text-xs text-muted-foreground">{done.geo ? tr("📍 location tagged", "📍 ubicación registrada") : tr("no GPS", "sin GPS")}</p>
            {!!done.lateMinutes && <p className="text-sm text-destructive">{tr(`Marked ${done.lateMinutes} min late`, `Marcado ${done.lateMinutes} min tarde`)}</p>}
            {done.early && <p className="text-warning">{tr("Early check-in — pending supervisor approval", "Entrada temprana — pendiente de aprobación del supervisor")}</p>}
            {done.offsite && <p className="text-warning">{tr("Recorded as off-site — supervisor will review", "Registrado fuera del sitio — el supervisor lo revisará")}</p>}
            {done.action === "out" && <p className="text-lg text-muted-foreground">{tr("Total today shows on your supervisor's board.", "El total de hoy aparece en el tablero de tu supervisor.")}</p>}
            {done.action === "out" && returnPath && <a href={returnPath} data-testid="return-travel" className="mt-2 inline-flex min-h-12 w-full items-center justify-center rounded-md border border-primary px-4 text-base font-semibold text-primary">{tr("Heading home? Track return travel", "¿Vas a casa? Registra el viaje de regreso")}</a>}
          </div> : <div className="space-y-2">
            <h1 className="text-4xl font-bold">{tr(`Hi ${info.first_name}!`, `¡Hola ${info.first_name}!`)}</h1>
            <p className="text-2xl font-semibold">{info.location_name}</p>
            {mapsHref && <a href={mapsHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-lg text-primary underline"><MapPin className="h-5 w-5" />{info.address}</a>}
            {info.report_at && !onSite && <p className="text-lg text-muted-foreground">{tr("Report:", "Presentarse:")} {localStamp(info.report_at,info.timezone || 'America/Chicago')}</p>}
            {info.on_site_since && <p className="text-xl">{tr("On site since", "En el sitio desde")} {t(info.on_site_since)}</p>}
          </div>}
          {(!done || done.action === "in") && <Button onClick={punch} disabled={busy} className={`w-full h-28 text-2xl font-bold ${onSite ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : "bg-success text-success-foreground hover:bg-success/90"}`}>
            {busy ? <Loader2 className="h-8 w-8 animate-spin" /> : onSite ? tr("CHECK OUT", "REGISTRAR SALIDA") : tr("I'M HERE — CHECK IN", "YA LLEGUÉ — REGISTRAR ENTRADA")}
          </Button>}
          {(token || demo) && <ShiftExtensionRequest token={token || 'demo'} demoInfo={demo ? { timezone: demo.info.timezone, shift_end: demo.info.shift_end } : undefined} initialOpen={search.get('extension')==='1'} />}
        </>}
        {rejection?.reason === 'late' ? <LateCheckIn rejection={rejection} timezone={rejection.timezone||info?.timezone} busy={busy} onSubmit={async reason => { if(demo){setRejection(null);setSigning({...demo.intent('in'),lateReason:reason,lateMinutes:15});return;}if (!token || busy) return; const intent=readPunch(token); if (!intent) return; savePunch({...intent,lateReason:reason,tries:0});setRejection(null);blocked.current=false;await flush(); }} /> : rejection?.reason === 'before_shift' ? <EarlyCheckIn rejection={rejection} timezone={rejection.timezone||info?.timezone} busy={busy} onSubmit={async reason => { if(demo){setRejection(null);setSigning({...demo.intent('in'),earlyReason:reason,earlyFlagged:true});return;}if (!token || busy) return; const intent=readPunch(token); if (!intent) return; savePunch({...intent,earlyReason:reason,tries:0});setRejection(null);blocked.current=false;await flush(); }} /> : rejection && <div role="status" className={`rounded-md border-2 p-5 space-y-4 ${rejection.reason === 'already_signed_today' ? 'border-success text-success' : 'border-warning text-warning'}`}>
          <h1 className="text-2xl font-bold">{rejection.reason === 'out_of_range' ? tr(`You're ${Math.round(rejection.distance_m ?? 0)}m from ${info?.location_name || 'the site'} (allowed ${rejection.radius_m ?? 300}m)`, `Estás a ${Math.round(rejection.distance_m ?? 0)} m de ${info?.location_name || 'el sitio'} (permitido ${rejection.radius_m ?? 300} m)`) : rejection.reason === 'no_gps' ? tr("Couldn't get your location", "No se pudo obtener tu ubicación") : tr('Already signed in today at this site', 'Ya registraste tu entrada hoy en este sitio')}</h1>
          {rejection.reason === 'already_signed_today' ? <p>{rejection.in_at && `${tr('In','Entrada')} ${t(rejection.in_at)}`} {rejection.out_at && `${tr('Out','Salida')} ${t(rejection.out_at)}`}</p> : overriding ? <>
            <Textarea aria-label={tr("Off-site reason", "Motivo fuera del sitio")} placeholder={tr("Reason (required)", "Motivo (obligatorio)")} value={overrideReason} maxLength={1000} onChange={e => setOverrideReason(e.target.value)} />
            <Button className="w-full min-h-14" disabled={!overrideReason.trim() || busy} onClick={override}>{tr("Record check-in", "Registrar entrada")}</Button>
          </> : <Button className="w-full h-20 text-xl" onClick={() => setOverriding(true)}>{tr("I'M ON SITE ANYWAY", "ESTOY EN EL SITIO DE TODAS FORMAS")}</Button>}
        </div>}
        {error && <p role="alert" className="text-lg text-destructive">{error} <CompanyTextLink className="underline" /></p>}
      </div>}
    </div>
  );
}
