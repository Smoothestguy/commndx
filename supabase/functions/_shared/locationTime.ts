export function locationZone(location: {timezone?: string | null}, project?: {timezone?: string | null}) {
  return location.timezone || project?.timezone || 'America/Chicago';
}
export function zoneLabel(zone: string, at: string | number) {
  const long = new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'long'}).formatToParts(new Date(at)).find(p=>p.type==='timeZoneName')?.value || zone;
  return long.replace(/ (Standard|Daylight) Time$/, '');
}
export function localStamp(at: string | number, zone: string) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(at));
  const v=(k:string)=>parts.find(p=>p.type===k)?.value;
  return `${v('year')}-${v('month')}-${v('day')} ${v('hour')}${v('minute')} ${zoneLabel(zone,at)} (${zone})`;
}
export function dayLabel(at: string | number, zone: string) {
  return new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',month:'short',day:'numeric'}).format(new Date(at)).replace(',','');
}
const hhmm=(t:string)=>t.slice(0,5).replace(':','');
// Passing `city` (even empty) adds the date and city so the text can't be read as another day or place.
export function preshiftMessage(time:string,zone:string,start:number,name:string,link:string,end?:string,city?:string|null) {
  const begins=hhmm(time);
  const dated=city!==undefined;
  return `FRG: Clock in for your ${dated?dayLabel(start,zone)+' ':''}${begins}${end?'–'+hhmm(end):''} ${zoneLabel(zone,start)} shift at ${name}${dated&&city?', '+city:''}. Early taps count from ${begins}; extra time requires approval: ${link}`;
}
export function expectedMessage(start:number,zone:string,time:string,end:string,name:string,city:string|null|undefined,link:string) {
  return `FRG: You're expected today, ${dayLabel(start,zone)}, ${hhmm(time)}–${hhmm(end)} ${zoneLabel(zone,start)} at ${name}${city?', '+city:''}. Extra time requires approval. Tap to sign in: ${link}`;
}
