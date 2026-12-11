import {dayAt,midnightAt,addDay} from './reconciliation.ts';
export function shiftAt(day:string,time:string,zone:string){const [h,m]=time.split(':').map(Number);const target=Date.parse(`${day}T${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00Z`);let t=midnightAt(day,zone)+(h*60+m)*60000;for(let i=0;i<3;i++){const p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(t));const v=(k:string)=>p.find(x=>x.type===k)?.value;t+=target-Date.parse(`${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}:${v('second')}Z`);}return t;}
export function rosterThresholds(now:number,zone:string,dayStart:string,nightStart:string,inAt:string|null,dayEnd=nightStart,nightEnd=dayStart){const day=dayAt(new Date(now).toISOString(),zone),start=shiftAt(day,dayStart,zone);let end:number|null=null;if(inAt){const inDay=dayAt(inAt,zone),ds=shiftAt(inDay,dayStart,zone),ns=shiftAt(inDay,nightStart,zone),at=Date.parse(inAt),isDay=at>=ds&&at<ns;const shiftDay=!isDay&&at<ds?new Date(Date.parse(inDay+'T12:00:00Z')-86400000).toISOString().slice(0,10):inDay;const begins=isDay?dayStart:nightStart,ends=isDay?dayEnd:nightEnd;end=shiftAt(ends.slice(0,5)<=begins.slice(0,5)?addDay(shiftDay):shiftDay,ends,zone);}return {day,remind:now>=start+15*60000,supervisor:now>=start+30*60000,checkout:end!=null&&now>=end+30*60000};}
export function preshiftAt(now:number,zone:string,dayStart:string,nightStart:string,leadMinutes=5){
 if(!Number.isFinite(leadMinutes)||leadMinutes<0)return null;
 const day=dayAt(new Date(now).toISOString(),zone);
 for(const d of [day,addDay(day)])for(const time of [dayStart,nightStart]){const start=shiftAt(d,time,zone);if(now>=start-leadMinutes*60000&&now<start)return {day:d,time:time.slice(0,5),start};}
 return null;
}
export function checkoutKind(now:number,regularDue:boolean,extension:{status:string;until_at:string}|null){
 if(extension?.status==='approved'&&Number.isFinite(Date.parse(extension.until_at)))return now>=Date.parse(extension.until_at)?'checkout-ext':null;
 return regularDue?'checkout':null;
}

// Worker sign-in texts: never before the site's start date, never on the local day the person was assigned,
// and only for the shift that person works (their choice, else day). A missed sign-in text has a two-hour window.
export const NO_SHOW_WINDOW_MINUTES=120;
export function workerShift(choice:string|null|undefined){return choice==='night'?'night':'day';}
export function workerTextGate(o:{kind:'preshift'|'no_show'|'leave_by';day?:string;now:number;zone:string;assignedAt:string|null;startDate:string|null;shift:string|null|undefined;dayStart:string;nightStart:string;preshift?:{day:string;time:string}|null}):{send:boolean;reason?:string;day?:string}{
 const mine=(workerShift(o.shift)==='night'?o.nightStart:o.dayStart).slice(0,5);
 const today=dayAt(new Date(o.now).toISOString(),o.zone);
 let target=today;
 if(o.kind==='preshift'){if(!o.preshift)return {send:false,reason:'no_shift'};if(o.preshift.time.slice(0,5)!==mine)return {send:false,reason:'other_shift'};target=o.preshift.day;}
 else if(o.kind==='leave_by'){if(!o.day)return {send:false,reason:'no_shift'};target=o.day;}
 else{const start=shiftAt(today,mine,o.zone);if(o.now<start+15*60000||o.now>=start+NO_SHOW_WINDOW_MINUTES*60000)return {send:false,reason:'outside_shift'};}
 if(o.startDate&&target<o.startDate)return {send:false,reason:'before_start'};
 const assigned=o.assignedAt?Date.parse(o.assignedAt):NaN;
 if(!Number.isFinite(assigned)||assigned>o.now)return {send:false,reason:'not_assigned_yet'};
 if(dayAt(new Date(assigned).toISOString(),o.zone)>=target)return {send:false,reason:'assigned_today'};
 return {send:true,day:target};
}
