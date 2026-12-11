import {test} from 'node:test';
import assert from 'node:assert/strict';
import {locationZone,localStamp,preshiftMessage,expectedMessage} from '../../supabase/functions/_shared/locationTime.ts';
import {preshiftAt,shiftAt,workerTextGate} from '../../supabase/functions/_shared/rosterRules.ts';
test('5049 0730 Eastern has 0725 Eastern reminder, not Central',()=>{
 const now=Date.parse('2026-11-07T12:25:00Z');
 const p=preshiftAt(now,'America/New_York','07:30:00','19:30:00',5);
 assert.equal(p?.start,Date.parse('2026-11-07T12:30:00Z'));
 assert.equal(localStamp(now,'America/New_York'),'2026-11-07 0725 Eastern (America/New_York)');
 assert.equal(preshiftMessage(p.time,'America/New_York',p.start,'5049-FCOCO','[signing link]'),'FRG: Clock in for your 0730 Eastern shift at 5049-FCOCO. Early taps count from 0730; extra time requires approval: [signing link]');
 assert.equal(preshiftAt(Date.parse('2026-11-07T12:24:59Z'),'America/New_York','07:30','19:30',5),null);
 assert.equal(preshiftAt(p.start,'America/New_York','07:30','19:30',5),null);
});
test('timezone fallback is location then project then Chicago',()=>{
 assert.equal(locationZone({timezone:'America/New_York'},{timezone:'America/Denver'}),'America/New_York');
 assert.equal(locationZone({}, {timezone:'America/Denver'}),'America/Denver');
 assert.equal(locationZone({}),'America/Chicago');
});
test('Eastern shifts retain 0730 across DST transition',()=>{
 assert.equal(new Date(shiftAt('2026-10-31','07:30','America/New_York')).toISOString(),'2026-10-31T11:30:00.000Z');
 assert.equal(new Date(shiftAt('2026-11-01','07:30','America/New_York')).toISOString(),'2026-11-01T12:30:00.000Z');
});
// Site 5052, Eastern, day 0700 / night 1900, start date 2026-12-12.
const gate=(kind,at,extra={})=>workerTextGate({kind,now:Date.parse(at),zone:'America/New_York',assignedAt:'2026-12-10T15:00:00Z',startDate:'2026-12-12',shift:null,dayStart:'07:00',nightStart:'19:00',...extra});
test('no sign-in text before the start date',()=>{
 assert.deepEqual(gate('no_show','2026-12-11T12:20:00Z'),{send:false,reason:'before_start'});
 assert.equal(gate('preshift','2026-12-11T11:56:00Z',{preshift:{day:'2026-12-11',time:'07:00'}}).reason,'before_start');
 assert.equal(gate('no_show','2026-12-12T12:20:00Z').send,true);
});
test('no sign-in text on the day the person was assigned',()=>{
 assert.equal(gate('no_show','2026-12-12T12:20:00Z',{assignedAt:'2026-12-12T10:00:00Z'}).reason,'assigned_today');
 assert.equal(gate('no_show','2026-12-13T12:20:00Z',{assignedAt:'2026-12-12T10:00:00Z'}).send,true);
});
test('a day-shift worker gets no text at 2330 or for the night shift',()=>{
 assert.equal(gate('no_show','2026-12-13T04:30:00Z').reason,'outside_shift');
 assert.equal(gate('preshift','2026-12-12T23:56:00Z',{preshift:{day:'2026-12-12',time:'19:00'}}).reason,'other_shift');
 assert.equal(gate('preshift','2026-12-12T23:56:00Z',{shift:'night',preshift:{day:'2026-12-12',time:'19:00'}}).send,true);
 assert.equal(gate('no_show','2026-12-12T12:20:00Z',{shift:'night'}).reason,'outside_shift');
});
test('sign-in texts carry the date, city and time zone',()=>{
 const start=shiftAt('2026-12-12','07:00','America/New_York');
 assert.equal(expectedMessage(start,'America/New_York','07:00','19:00','Site 5052','West Palm Beach, FL','[link]'),"FRG: You're expected today, Sat Dec 12, 0700–1900 Eastern at Site 5052, West Palm Beach, FL. Extra time requires approval. Tap to sign in: [link]");
 assert.equal(preshiftMessage('07:00','America/New_York',start,'Site 5052','[link]','19:00','West Palm Beach, FL'),'FRG: Clock in for your Sat Dec 12 0700–1900 Eastern shift at Site 5052, West Palm Beach, FL. Early taps count from 0700; extra time requires approval: [link]');
});
