// npm run test:clock — no browser or network. Extract exactly the core shipped
// in tools/clock.html. Local calendar fixtures use the 2024 US DST transitions.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

process.env.TZ = 'America/New_York';
const html = readFileSync(new URL('../tools/clock.html', import.meta.url), 'utf8');
const core = html.match(/<script id="core">([\s\S]+?)<\/script>/)[1];
const C = runInNewContext(core + '\nClock');
for (const bad of ['', ' ', null, '٠٧:٠٥', '19:78', '24:00', '00:23pm', '13:00AM',
                   '-1:00', '0', '12:3', '1e10', '7:3:0', 'a'.repeat(100000)]) {
  assert.equal(C.parse(bad), null);
}
for (const [raw, time] of [
  ['  7:03 pm  ', '19:03'], ['12:00 AM','00:00'], ['12:05pm','12:05'],
  ['23,59','23:59'], ['7.03','07:03'], [' 7 : 03 ','07:03'], ['0000','00:00'],
  ['730','07:30'], ['2359','23:59']
]) assert.equal(C.parse(raw), time);
assert.equal(C.date(new Date(2024,1,29)), 'Thursday, Feb 29, 2024');
assert.equal(C.format('00:00:09', true), '00:00:09');
assert.equal(C.format('00:00:09', false), '12:00:09AM');
assert.equal(C.format('12:05:01', false), '12:05:01PM');
assert.equal(C.format('13:02:09', false), '01:02:09PM');
assert.equal(C.format('07:03', false), '07:03AM');
assert.equal(C.repeats.weekdays, 'Mon–Fri');
assert.equal(C.next({enabled:false,time:'07:00'},0), Infinity);
for (const [start, repeat, time, target, delay] of [
  ['2024-03-01T23:59:59','once','00:00','2024-03-02T00:00','1m'],
  ['2024-03-01T23:59','weekdays','07:30','2024-03-04T07:30','55h 31m'],
  ['2024-03-02T07:30','weekends','07:30','2024-03-03T07:30','24h 0m'],
  ['2024-03-03T08:00','weekends','07:00','2024-03-09T07:00','143h 0m'],
  ['2024-03-01T11:15','daily','12:00','2024-03-01T12:00','45m'],
  ['2024-02-28T23:59','daily','00:01','2024-02-29T00:01','2m'],
  ['2024-12-31T23:59','once','00:00','2025-01-01T00:00','1m'],
  ['2024-03-09T07:30','daily','07:30','2024-03-10T07:30','23h 0m'],
  ['2024-03-10T01:59','daily','02:30','2024-03-10T03:30','31m'],
  ['2024-11-02T07:30','daily','07:30','2024-11-03T07:30','25h 0m'],
  ['2024-11-03T00:59','daily','01:30','2024-11-03T05:30Z','31m'],
  ['2024-11-03T05:30Z','daily','01:30','2024-11-04T06:30Z','25h 0m']
]) {
  const from = Date.parse(start);
  const t = C.next({time,repeat,enabled:true},from);
  assert.equal(t, Date.parse(target), start);
  assert.equal(C.countdown(t-from),delay);
}
assert.equal(C.zone(new Date(2024,6,1)).dst,true);
assert.equal(C.zone(new Date(2024,0,1)).offset,'UTC-05:00');
process.env.TZ='Asia/Kathmandu';
assert.equal(C.zone(new Date(2024,1,1)).offset,'UTC+05:45');
const t = 1704067200000;
assert.equal(C.sample({iso8601:'2024-01-01T00:00:00Z'},t,t+50).offset,-25);
assert.equal(C.sample({utc_datetime:'2024-01-01T00:00:00.123456+00:00'},t,t+50).offset,98);
assert.equal(C.sample({timezone:'UTC',date:'2024-01-01',time:'00:00:00.124467'},t,t+50).offset,99);
assert.equal(C.sample({unixtime:t/1000},t,t+50).offset,475);
assert.equal(C.sample({iso8601:'invalid'},t,t+50),null);
assert.equal(C.sample({unixtime:0},t,t+50),null);
assert.equal(C.sample({unixtime:t/1000},t,t+6001),null);
console.log('Clock parsing, display, calendar, DST and sync fixtures passed.');
