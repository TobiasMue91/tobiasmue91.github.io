#!/usr/bin/env node
// Test suite for tools/sleep_cycle_calculator.html (Sleep Cycle Calculator).
//
// Runs the page's DOM-free <script id="core"> block in Node, in a fixed time zone (Europe/Berlin, and
// America/New_York for the DST checks), so "now" and the clock on the wall are the same for everyone.
// The page promises bedtimes and alarm times a person can set without checking: bedtime = wake-up time
// minus n whole cycles minus the time to fall asleep, alarm = bedtime plus the time to fall asleep plus
// n cycles. Expected values are worked out by hand from that rule, and across the two DST nights from
// UTC (the real minutes asleep, not the wall-clock difference). The samples the old page produced at
// 22:00 are kept where the old page was right; where it was wrong (a bedtime after midnight read as
// this morning, all-passed lists with nothing to do) the expected value says what is right instead.
// Also: what people type for a time ("7am", "19.30", "0730", "noon", other digit scripts), the
// minutes fields, the old page's saved sleepCalcPrefs, links, and a seeded sweep of the invariants.
//
//   node test/sleep_cycle_calculator.mjs               # everything
//   node test/sleep_cycle_calculator.mjs parse dst     # named suites only
//
// Suites: parse, compute, dst, format, saves, sweep.

process.env.TZ = 'Europe/Berlin';
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'sleep_cycle_calculator.html');
const ALL = ['parse', 'compute', 'dst', 'format', 'saves', 'sweep'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, URLSearchParams, Date, JSON, Math};
vm.runInNewContext(src, ctx);
const S = ctx.module.exports;

const local = (y, mo, d, h, mi, s = 0) => new Date(y, mo - 1, d, h, mi, s);
const hm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
const run = (mode, time, now, o = {}) => S.compute({mode, time: typeof time === 'string' ? S.parseTime(time).min : time,
  fallAsleep: o.fall ?? 14, cycle: o.cycle ?? 90, now});
const targets = res => res.rows.map(r => hm(r.target) + (r.passed ? '×' : ''));
const NIGHT = local(2026, 12, 12, 22, 0);   // the old page's samples were taken at 22:00

if (suites.includes('parse')) {
  section('parse');
  const T = {
    '7': '07:00', '07': '07:00', '7:00': '07:00', '07:30': '07:30', '7.30': '07:30', '7,30': '07:30', '7h30': '07:30', '7h': '07:00',
    '19:30': '19:30', '19.30 Uhr': '19:30', '7 o\'clock': '07:00', '730': '07:30', '0730': '07:30', '2330': '23:30', '0000': '00:00',
    '7am': '07:00', '7 AM': '07:00', '7 a.m.': '07:00', '7:15pm': '19:15', '7:15 P.M.': '19:15', '12am': '00:00', '12:30 am': '00:30',
    '12pm': '12:00', '12:45 pm': '12:45', '11:59 pm': '23:59', '6p': '18:00', '0:00': '00:00', '00:00': '00:00', '24:00': '00:00',
    '23:59': '23:59', 'noon': '12:00', 'Midday': '12:00', 'midnight': '00:00', '12 midnight': '00:00',
    '  7:30  ': '07:30', ' 7:30 am': '07:30', '７：３０': '07:30', '٧:٣٠': '07:30', '۷:۳۰': '07:30', '७:३०': '07:30',
    '7 : 30': '07:30', '6:45 am': '06:45', '1230pm': '12:30',
  };
  for (const [k, v] of Object.entries(T)) { const r = S.parseTime(k); eq(r.min != null ? S.toHHMM(r.min) : r, v, `parseTime(${JSON.stringify(k)})`); }
  for (const k of ['', '   ', null, undefined]) eq(!!S.parseTime(k).empty, true, `parseTime(${JSON.stringify(k)}) is empty`);
  for (const k of ['25:00', '24:30', '7:60', '13pm', '0am', '0 pm', '7:5', 'seven', '7:30:15', '-7', '7.5.3', 'abc', '99999', '1:2:3', '12345', '7 xm'])
    check(typeof S.parseTime(k).error === 'string', `parseTime(${JSON.stringify(k)}) is an error`, JSON.stringify(S.parseTime(k)));
  check(/7:05 or 7:50/.test(S.parseTime('7:5').error), 'a one-digit minute says what was meant', S.parseTime('7:5').error);
  check(/1 to 12/.test(S.parseTime('13pm').error), '13pm says am/pm hours run 1 to 12');
  check(/0 to 23/.test(S.parseTime('25:00').error), '25:00 says hours go 0 to 23');
  check(/0 to 23 and minutes from 00 to 59/.test(S.parseTime('25:70').error), '25:70 names both the hour and the minutes');
  check(/^\u201c7:60\u201d isn\u2019t a time\. Minutes go from 00 to 59\.$/.test(S.parseTime('7:60').error), '7:60 names the minutes', S.parseTime('7:60').error);
  const M = [['14', 14], [' 14 ', 14], ['14 min', 14], ['14min', 14], ['14 minutes', 14], ["14'", 14], ['12,5', 13], ['12.4', 12], ['0', 0], ['60', 60], ['١٤', 14]];
  for (const [k, v] of M) eq(S.parseMinutes(k, S.FALL, 'x').value, v, `parseMinutes(${JSON.stringify(k)})`);
  for (const k of ['', 'abc', '-5', '61', '1e2', '14 h', '1,2,3'])
    check(S.parseMinutes(k, S.FALL, 'x').value == null && typeof S.parseMinutes(k, S.FALL, 'x').error === 'string', `parseMinutes(${JSON.stringify(k)}) refused`);
  eq(S.parseMinutes('59', S.CYCLE, 'x').value, undefined, 'a 59-minute cycle is refused');
  eq(S.parseMinutes('120', S.CYCLE, 'x').value, 120, 'a 120-minute cycle is fine');
}

if (suites.includes('compute')) {
  section('compute');
  // The old page's samples at 22:00 with 14 minutes to fall asleep.
  let r = run('wake', '07:00', NIGHT);
  eq(targets(r), ['21:46×', '23:16', '00:46', '02:16'], 'wake 07:00: bedtimes, earliest first, 21:46 already passed');
  eq(r.rows.map(x => x.cycles), [6, 5, 4, 3], 'wake 07:00: 6, 5, 4, 3 cycles');
  eq(r.best, 5, 'wake 07:00: 23:16 (5 cycles, 7 h 30 min) is the pick');
  eq(r.rows.map(x => x.sleepMin), [540, 450, 360, 270], 'sleep counts whole cycles, not the time to fall asleep');
  eq(r.rows.map(x => x.recommended), [true, true, false, false], '9 h and 7 h 30 min are within 7 to 9 h');
  eq(hm(r.rows[1].asleep), '23:30', 'asleep 14 min after going to bed');
  eq(targets(run('wake', '12:00', NIGHT)), ['02:46', '04:16', '05:46', '07:16'], 'wake at noon: tomorrow noon');
  eq(targets(run('wake', '07:00', NIGHT, {fall: 5})), ['21:55×', '23:25', '00:55', '02:25'], 'wake 07:00, 5 min to fall asleep');
  eq(targets(run('wake', '07:00', NIGHT, {fall: 45})), ['21:15×', '22:45', '00:15', '01:45'], 'wake 07:00, 45 min to fall asleep');
  eq(targets(run('wake', '07:00', NIGHT, {fall: 0})), ['22:00', '23:30', '01:00', '02:30'], 'wake 07:00, falls asleep at once (old page clamped 0 to 5); 22:00 is now, not passed');
  eq(targets(run('sleep', '23:30', NIGHT)), ['04:14', '05:44', '07:14', '08:44'], 'bed 23:30: alarms');
  eq(run('sleep', '23:30', NIGHT).rows.map(x => x.cycles), [3, 4, 5, 6], 'bed 23:30: 3, 4, 5, 6 cycles');
  eq(run('sleep', '23:30', NIGHT).best, 5, 'bed 23:30: 07:14 is the pick');
  eq(targets(run('sleep', '23:00', NIGHT, {fall: 30})), ['04:00', '05:30', '07:00', '08:30'], 'bed 23:00, 30 min to fall asleep');
  eq(targets(run('now', 0, NIGHT)), ['02:44', '04:14', '05:44', '07:14'], 'sleep now at 22:00');
  eq(targets(run('now', 0, local(2026, 12, 12, 23, 47, 30))), ['04:31', '06:01', '07:31', '09:01'], 'sleep now at 23:47:30: seconds dropped');
  // Where the old page was wrong.
  r = run('sleep', '00:15', NIGHT);
  eq(targets(r), ['04:59', '06:29', '07:59', '09:29'], 'bed 00:15 typed at 22:00 means tonight (old page: this morning, all passed)');
  eq(r.anchor.getDate(), 13, 'bed 00:15 at 22:00 is on the 13th');
  eq(run('sleep', '21:30', NIGHT).anchor.getDate(), 12, 'bed 21:30 typed at 22:00: half an hour ago still counts as tonight');
  eq(run('sleep', '20:30', NIGHT).anchor.getDate(), 13, 'bed 20:30 typed at 22:00: tomorrow evening');
  r = run('wake', '00:00', NIGHT);
  eq(targets(r), ['14:46×', '16:16×', '17:46×', '19:16×', '22:16'], 'wake at midnight from 22:00: 3 to 6 cycles have passed, one cycle is still possible');
  eq([r.best, r.nap], [1, true], 'wake at midnight: the one cycle left is the pick');
  r = run('wake', '06:00', local(2026, 12, 13, 3, 40));
  eq(targets(r), ['20:46×', '22:16×', '23:46×', '01:16×', '04:16'], 'wake 06:00 at 03:40: only one cycle left (the passed two-cycle nap is not added)');
  eq(r.best, 1, 'wake 06:00 at 03:40: 04:16 is the pick');
  eq(r.sleepNow && [hm(r.sleepNow.bed), r.sleepNow.sleepMin], ['03:40', 126], 'wake 06:00 at 03:40: bed now gives 2 h 6 min, offered beside it');
  eq(run('wake', '07:00', NIGHT).sleepNow, null, 'wake 07:00 at 22:00: 23:16 is close and gives a full night, no bed-now row');
  r = run('wake', '06:45', local(2026, 12, 12, 23, 52));
  eq(r.sleepNow && r.sleepNow.sleepMin, 399, 'wake 06:45 at 23:52: bed now gives 6 h 39 min against 6 h at 00:31');
  eq(run('sleep', '23:00', NIGHT).sleepNow, null, 'bed mode never offers it');
  eq(run('wake', '06:00', local(2026, 12, 13, 3, 40)).lead, 'now', 'at 03:40 bed now (2 h 6 min) leads over 04:16 (1 h 30 min)');
  r = run('wake', '06:45', local(2026, 12, 12, 23, 52));
  eq([r.lead, r.offerNow], ['cycle', true], 'at 23:52 the 00:31 bedtime (6 h) leads and bed now (6 h 39 min) is offered beside it');
  eq(run('wake', '07:00', NIGHT).lead, 'cycle', 'at 22:00 the 23:16 bedtime leads');
  r = run('wake', '06:30', local(2026, 12, 13, 0, 0));
  eq([r.lead, r.offerNow, r.best, r.sleepNow && r.sleepNow.sleepMin], ['cycle', false, 4, 376], 'at 00:00 for 06:30: bed now gains 16 min over 00:16 (6 h), offered but does not lead');
  r = run('wake', '06:00', local(2026, 12, 13, 4, 30));
  eq([r.best, r.nap], [null, false], 'wake 06:00 at 04:30: nothing left, no pick');
  eq(run('wake', '07:00', local(2026, 12, 12, 7, 0)).anchor.getDate(), 13, 'wake 07:00 asked at 07:00: tomorrow');
  eq(run('wake', '07:00', local(2026, 12, 12, 6, 59)).anchor.getDate(), 12, 'wake 07:00 asked at 06:59: today');
  // The pick moves with the cycle length.
  eq(run('wake', '07:00', local(2026, 12, 12, 18, 0), {cycle: 100}).best, 5, '100-min cycles: 5 cycles (8 h 20 min)');
  eq(run('wake', '07:00', local(2026, 12, 12, 18, 0), {cycle: 80}).best, 6, '80-min cycles: 6 cycles (8 h)');
  eq(run('wake', '07:00', local(2026, 12, 12, 18, 0), {cycle: 60}).best, 6, '60-min cycles: nothing reaches 7 h, the longest (6 h) is the pick');
  eq(targets(run('wake', '07:00', local(2026, 12, 12, 18, 0), {cycle: 120})), ['18:46', '20:46', '22:46', '00:46'], '120-min cycles');
  // Year and month ends.
  eq(run('sleep', '23:00', local(2026, 12, 31, 22, 0)).rows[2].wake.getFullYear(), 2027, 'New Year’s Eve: alarms on 1 January 2027');
  eq(hm(run('wake', '07:00', local(2028, 2, 28, 22, 0)).anchor) + ' ' + run('wake', '07:00', local(2028, 2, 28, 22, 0)).anchor.getDate(), '07:00 29', 'leap year: wake on 29 February');
}

if (suites.includes('dst')) {
  section('dst');
  // Europe/Berlin springs forward 2027-03-28 02:00 -> 03:00 and falls back 2026-10-25 03:00 -> 02:00.
  // Wake 07:00 CEST = 05:00 UTC; 5 cycles + 14 min = 464 min earlier = 21:16 UTC = 22:16 CET.
  let r = run('wake', '07:00', local(2027, 3, 27, 20, 0));
  eq(hm(r.rows.find(x => x.cycles === 5).bed), '22:16', 'spring forward: bed 22:16 for 7 h 30 min of real sleep (wall clock says 23:16)');
  eq((r.anchor - r.rows.find(x => x.cycles === 5).asleep) / 60000, 450, 'spring forward: 450 real minutes asleep');
  // Wake 07:00 CET = 06:00 UTC; -464 min = 22:16 UTC on the 24th = 00:16 CEST on the 25th.
  r = run('wake', '07:00', local(2026, 10, 24, 20, 0));
  eq(hm(r.rows.find(x => x.cycles === 5).bed), '00:16', 'fall back: bed 00:16 for 7 h 30 min of real sleep');
  // Sleep now at 00:00 CET 2027-03-28 (= 23:00 UTC): +14 +270 = 03:44 UTC = 05:44 CEST.
  eq(targets(run('now', 0, local(2027, 3, 28, 0, 0))), ['05:44', '07:14', '08:44', '10:14'], 'sleep now across spring forward');
  // A bedtime typed into the missing hour (02:30 does not exist on 2027-03-28) comes out as 03:30.
  eq(hm(run('sleep', '02:30', local(2027, 3, 28, 1, 0)).anchor), '03:30', 'a bedtime in the skipped hour moves to the next real time');
  process.env.TZ = 'America/New_York';
  // New York springs forward 2027-03-14. Wake 06:30 EDT = 10:30 UTC; -(6*90+14)=554 min -> 01:16 UTC = 20:16 EST.
  r = run('wake', '06:30', new Date(2027, 2, 13, 18, 0));
  eq(hm(r.rows.find(x => x.cycles === 6).bed), '20:16', 'New York, spring forward: 6 cycles before 06:30');
  // New York falls back 2026-11-01. Bed 23:00 EDT = 03:00 UTC; +14+450 = 10:44 UTC = 05:44 EST.
  r = run('sleep', '23:00', new Date(2026, 9, 31, 21, 0));
  eq(hm(r.rows.find(x => x.cycles === 5).wake), '05:44', 'New York, fall back: alarm after 5 cycles');
  process.env.TZ = 'Europe/Berlin';
}

if (suites.includes('format')) {
  section('format');
  const d = (h, m) => local(2026, 12, 12, h, m);
  eq(S.clock(d(23, 16), true), '11:16 PM', '12-hour evening');
  eq(S.clock(d(0, 46), true), '12:46 AM', '12-hour, just after midnight');
  eq(S.clock(d(12, 0), true), '12:00 PM', '12-hour noon');
  eq(S.clock(d(7, 5), true), '7:05 AM', '12-hour, no leading zero');
  eq(S.clock(d(0, 46), false), '00:46', '24-hour after midnight');
  eq(S.clock(d(7, 5), false), '07:05', '24-hour morning');
  eq([S.duration(450), S.duration(540), S.duration(45), S.duration(90), S.duration(0)], ['7 h 30 min', '9 h', '45 min', '1 h 30 min', '0 min'], 'durations');
  eq(S.relative(d(23, 16), NIGHT), 'in 1 h 16 min', 'relative, same evening');
  eq(S.relative(local(2026, 12, 13, 0, 46), NIGHT), 'in 2 h 46 min', 'relative, after midnight: no "tomorrow" for a time a few hours away');
  eq(S.relative(local(2026, 12, 13, 12, 0), NIGHT), 'in 14 h · tomorrow', 'relative, tomorrow noon says tomorrow');
  eq(S.relative(local(2026, 12, 11, 23, 0), NIGHT), '23 h ago · yesterday', 'relative, yesterday');
  eq(S.relative(d(21, 46), NIGHT), '14 min ago', 'relative, passed');
  eq(S.relative(d(19, 0), NIGHT), '3 h ago', 'relative, whole hours ago');
  eq(S.relative(d(22, 0), local(2026, 12, 12, 22, 0, 40)), 'now', 'relative, this minute');
  eq(S.relative(local(2027, 1, 1, 0, 30), local(2026, 12, 31, 23, 0)), 'in 1 h 30 min', 'relative across the year end');
  const r = run('wake', '07:00', NIGHT), row = r.rows.find(x => x.cycles === 5);
  eq(S.summary(r, row, true, 14), 'Go to bed at 11:16 PM to wake up at 7:00 AM: 5 sleep cycles, 7 h 30 min of sleep (allowing 14 min to fall asleep).', 'copy text, wake mode');
  const r2 = run('sleep', '23:30', NIGHT);
  eq(S.summary(r2, r2.rows[0], false, 14), 'Going to bed at 23:30, wake up at 04:14: 3 sleep cycles, 4 h 30 min of sleep (allowing 14 min to fall asleep).', 'copy text, bed mode, 24 h');
}

if (suites.includes('saves')) {
  section('saves');
  const D = {...S.DEFAULTS};
  eq({...S.loadPrefs(null)}, D, 'nothing saved: defaults');
  eq({...S.loadPrefs('not json')}, D, 'broken JSON: defaults');
  eq({...S.loadPrefs('[1,2]')}.mode, 'wake', 'an array: defaults');
  eq({...S.loadPrefs('{"mode":"wake","fallAsleep":14,"wakeTime":"06:15"}')}, {...D, wakeTime: '06:15'}, 'old page, wake mode: the wake time comes back (the old page lost it)');
  eq({...S.loadPrefs('{"mode":"sleep","fallAsleep":20,"sleepTime":"22:45"}')}, {...D, mode: 'sleep', fallAsleep: 20, sleepTime: '22:45'}, 'old page, bed mode');
  eq({...S.loadPrefs('{"mode":"now","fallAsleep":45}')}, {...D, mode: 'now', fallAsleep: 45}, 'old page, sleep now');
  eq({...S.loadPrefs('{"mode":"wake","wakeTime":""}')}.wakeTime, '07:00', 'old page saved an empty time: default');
  eq({...S.loadPrefs('{"mode":"party","fallAsleep":500,"cycle":7,"clock":"13","wakeTime":"99:99"}')}, D, 'nonsense: defaults');
  const s = {...D, mode: 'sleep', sleepTime: '23:40', fallAsleep: 10, cycle: 95, clock: '24'};
  eq({...S.loadPrefs(S.savePrefs(s))}, s, 'save and load round trip');
  const saved = JSON.parse(S.savePrefs(s));
  eq(['mode', 'fallAsleep', 'wakeTime', 'sleepTime'].every(k => k in saved), true, 'the old keys are still written');
  // Links
  const P = q => { const p = S.parseParams(q); return {...p.state, ...Object.fromEntries(Object.entries(p.errors).map(([k]) => ['err_' + k, true]))}; };
  eq(P('?mode=wake&time=06:30'), {mode: 'wake', wakeTime: '06:30'}, 'link: wake 06:30');
  eq(P('?wake=7am'), {mode: 'wake', wakeTime: '07:00'}, 'link: ?wake=7am');
  eq(P('?bed=23:30'), {mode: 'sleep', sleepTime: '23:30'}, 'link: ?bed=23:30');
  eq(P('?mode=bed&time=11pm'), {mode: 'sleep', sleepTime: '23:00'}, 'link: mode=bed');
  eq(P('?mode=now&fall=20&cycle=100'), {mode: 'now', fallAsleep: 20, cycle: 100}, 'link: sleep now with settings');
  eq(P('?mode=wake&time=25:70&fall=abc'), {mode: 'wake', err_time: true, err_fall: true}, 'link: bad values are errors, not silently replaced');
  eq(P(''), {}, 'no link parameters');
  eq(P('?utm_source=x'), {}, 'unrelated parameters ignored');
  eq(S.buildQuery({...D}), '?mode=wake&time=07:00', 'build: defaults');
  eq(S.buildQuery({...D, mode: 'now', fallAsleep: 20}), '?mode=now&fall=20', 'build: sleep now');
  eq(S.buildQuery({...D, mode: 'sleep', sleepTime: '22:15', cycle: 100}), '?mode=sleep&time=22:15&cycle=100', 'build: bed with cycle');
  for (const st of [{...D, wakeTime: '05:05'}, {...D, mode: 'sleep', sleepTime: '00:15', fallAsleep: 0}, {...D, mode: 'now', cycle: 120}]) {
    const back = S.parseParams(S.buildQuery(st)).state, want = {...D, ...back};
    eq([want.mode, want.wakeTime, want.sleepTime, want.fallAsleep, want.cycle], [st.mode, st.wakeTime, st.sleepTime, st.fallAsleep, st.cycle], 'link round trip ' + S.buildQuery(st));
  }
}

if (suites.includes('sweep')) {
  section('sweep');
  let seed = 20261212; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let bad = 0;
  for (let i = 0; i < 20000; i++) {
    const now = new Date(Date.UTC(2026, 0, 1) + Math.floor(rnd() * 730 * 86400) * 1000);
    const mode = ['wake', 'sleep', 'now'][Math.floor(rnd() * 3)], time = Math.floor(rnd() * 1440);
    const fall = Math.floor(rnd() * 61), cycle = 60 + Math.floor(rnd() * 61);
    const r = S.compute({mode, time, fallAsleep: fall, cycle, now});
    const ok = r.rows.every(x => (x.wake - x.asleep) === x.cycles * cycle * 60000 && (x.asleep - x.bed) === fall * 60000 && x.bed.getSeconds() === 0)
      && r.rows.every((x, j) => j === 0 || r.rows[j - 1].target <= x.target)
      && (r.best == null || !r.rows.find(x => x.cycles === r.best).passed)
      && (mode !== 'wake' || (r.anchor > now && r.anchor - now <= 25 * 3600000))
      && (mode === 'wake' || r.rows.every(x => !x.passed) || mode === 'sleep')
      && r.rows.length >= 4;
    if (!ok && bad++ < 5) console.log('  sweep fail', {now: now.toISOString(), mode, time, fall, cycle});
  }
  check(bad === 0, `20,000 random nights keep cycles exact, order chronological, pick not passed (${bad} bad)`);
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
