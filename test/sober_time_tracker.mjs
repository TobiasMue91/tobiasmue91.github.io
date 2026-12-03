#!/usr/bin/env node
// Test suite for tools/sober_time_tracker.html (Sober Time Tracker).
//
// Runs the page's DOM-free <script id="core"> block in Node's vm, in several time zones (the core reads the local
// wall clock, so each zone gets a fresh child process with TZ set). The page promises the day count a recovery group
// would give: the sobriety date is day 0 and each new calendar date adds one (AA and NA count this way), so a day
// lost or gained to daylight saving, to a time of day, or to UTC midnight is a failure. Expected day counts and
// year/month/day breakdowns were worked out with Python's datetime and dateutil.relativedelta, not with the page;
// milestone dates follow relativedelta's rule that a missing day becomes the month's last day (29 Feb + 1 year =
// 28 Feb). Money not spent follows the same calendar: whole months at the monthly figure, days at a day's share.
//
//   node test/sober_time_tracker.mjs                  # everything
//   node test/sober_time_tracker.mjs count parse      # named suites only
//   npx http-server -p 8099                           # the page suite needs it, and is skipped without it
//
// Suites: count, zones, milestones, parse, money, ics, page.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {execFileSync} from 'child_process';
import vm from 'vm';
import {createRequire} from 'module';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'sober_time_tracker.html');
const ALL = ['count', 'zones', 'milestones', 'parse', 'money', 'ics', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const load = () => { const ctx = {module: {exports: {}}}; vm.runInNewContext(src, ctx); return ctx.module.exports; };
const S = load();
const D = (y, m, d) => ({y, m, d});
const at = (y, m, d, h = 12, mi = 0, s = 0) => new Date(y, m - 1, d, h, mi, s);

// run a snippet of core calls in another time zone; returns its JSON
function inZone(tz, body) {
  const code = `const vm=require('vm');const ctx={module:{exports:{}}};vm.runInNewContext(${JSON.stringify(src)},ctx);const S=ctx.module.exports;
    const D=(y,m,d)=>({y,m,d});const at=(y,m,d,h=12,mi=0,s=0)=>new Date(y,m-1,d,h,mi,s);process.stdout.write(JSON.stringify((()=>{${body}})()));`;
  return JSON.parse(execFileSync(process.execPath, ['-e', code], {env: {...process.env, TZ: tz}}).toString());
}

if (suites.includes('count')) {
  section('count');
  const T = at(2026, 12, 3, 14, 5);
  // [start, days, years, months, days] from Python datetime / relativedelta, today 2026-12-03
  const cases = [[D(2000, 1, 1), 9833, 26, 11, 2], [D(2024, 2, 29), 1008, 2, 9, 4], [D(2025, 12, 3), 365, 1, 0, 0], [D(1990, 1, 1), 13485, 36, 11, 2],
    [D(2026, 11, 3), 30, 0, 1, 0], [D(2025, 8, 31), 459, 1, 3, 3], [D(2026, 1, 31), 306, 0, 10, 3], [D(2026, 12, 2), 1, 0, 0, 1], [D(2026, 12, 3), 0, 0, 0, 0]];
  for (const [s, days, y, m, d] of cases) {
    const r = S.compute(s, null, T, null);
    eq([r.days, r.ymd.y, r.ymd.m, r.ymd.d], [days, y, m, d], `${S.iso(s)} -> ${days} days, ${y}y ${m}m ${d}d`);
  }
  // the sobriety date is day 0 all day long, the next date is day 1 from its first minute
  eq(S.compute(D(2026, 12, 3), null, at(2026, 12, 3, 23, 59), null).days, 0, 'day 0 until midnight');
  eq(S.compute(D(2026, 12, 2), null, at(2026, 12, 3, 0, 0), null).days, 1, 'day 1 from 00:00');
  // a time of day never takes a day away: 9:30 pm on 29 Feb 2024 is still 1,008 days on 3 Dec 2026 at 14:05
  eq(S.compute(D(2024, 2, 29), 21 * 60 + 30, T, null).days, 1008, 'a time keeps the calendar count');
  // but it starts the clock: real hours, minutes, seconds since then
  const c = S.compute(D(2026, 12, 2), 21 * 60 + 30, at(2026, 12, 3, 1, 0, 7), null);
  eq([c.days, c.clock], [1, {h: 3, min: 30, s: 7}], 'clock from 9:30 pm');
  // a start later today is in the future until its time
  const f = S.compute(D(2026, 12, 3), 21 * 60 + 30, T, null);
  eq([f.future, f.untilDays, f.days], [true, 0, 0], 'later today is still to come');
  eq(S.compute(D(2026, 12, 3), 21 * 60 + 30, at(2026, 12, 3, 21, 30), null).future, false, 'started at the minute');
  const g = S.compute(D(2027, 1, 1), null, T, null);
  eq([g.future, g.untilDays], [true, 29], 'a quit date ahead counts down');
  eq(S.compute(D(2026, 11, 26), null, T, null).weeks, {w: 1, d: 0}, '7 days = 1 week');
  eq(S.breakdownText(S.compute(D(2025, 12, 3), null, T, null)), '1 year', 'breakdown text: exact year');
  eq(S.breakdownText(S.compute(D(2024, 10, 1), null, T, null)), '2 years, 2 months, 2 days', 'breakdown text: plurals');
  eq(S.breakdownText(S.compute(D(2026, 12, 3), null, T, null)), '0 days', 'breakdown text: day 0');
}

if (suites.includes('zones')) {
  section('zones');
  // the old page started the count at UTC midnight: New York at noon on day 0 showed 17 hours, Kiritimati nothing
  for (const tz of ['America/New_York', 'Europe/Berlin', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata', 'Australia/Lord_Howe', 'UTC']) {
    const r = inZone(tz, `const r=S.compute(D(2026,12,3),null,at(2026,12,3,12,0),null);const q=S.compute(D(2024,2,29),null,at(2026,12,3,0,30),null);return [r.days,r.future,r.clock.h,q.days];`);
    eq(r, [0, false, 12, 1008], `${tz}: noon on day 0 = 12 h; 00:30 counts the new date`);
  }
  // across daylight saving: the day count steps once per date, hours are real time
  const ny = inZone('America/New_York', `const a=S.compute(D(2026,3,7),null,at(2026,3,9,0,0),null);const b=S.compute(D(2026,10,31),null,at(2026,11,2,0,0),null);
    const c=S.compute(D(2026,3,8),120,at(2026,3,8,3,30),null);return [a.days,a.totalHours,b.days,b.totalHours,c.future,c.clock.h];`);
  eq(ny, [2, 47, 2, 49, 0 === 1, 0], 'New York: 2 days over the spring gap (47 h), 2 days over the autumn repeat (49 h), 2:00 in the gap');
  const lh = inZone('Australia/Lord_Howe', `const a=S.compute(D(2026,10,3),null,at(2026,10,5,0,0),null);return [a.days,a.totalMinutes];`);
  eq(lh, [2, 47 * 60 + 30], 'Lord Howe: half-hour shift, still 2 days');
  // milestone dates do not move with the zone
  const z = ['America/New_York', 'Asia/Tokyo', 'Pacific/Kiritimati'].map(tz => inZone(tz, `return S.compute(D(2026,1,1),null,at(2026,12,3),null).next.iso;`));
  eq(z, ['2027-01-01', '2027-01-01', '2027-01-01'], 'next milestone date is the same everywhere');
}

if (suites.includes('milestones')) {
  section('milestones');
  const T = at(2026, 12, 3, 14, 5);
  const r = S.compute(D(2024, 2, 29), null, T, null), by = k => r.milestones.find(m => m.k === k);
  eq([by('d1').iso, by('w1').iso, by('d30').iso, by('d90').iso, by('d100').iso, by('d1000').iso], ['2024-03-01', '2024-03-07', '2024-03-30', '2024-05-29', '2024-06-08', '2026-11-25'], 'day milestones (Python timedelta)');
  eq([by('m6').iso, by('y1').iso, by('m18').iso, by('y3').iso, by('y4').iso], ['2024-08-29', '2025-02-28', '2025-08-29', '2027-02-28', '2028-02-29'], 'calendar milestones from 29 Feb (relativedelta)');
  eq([r.last.label, r.next.label, r.next.iso, r.next.inDays], ['1,000 days', '3 years', '2027-02-28', 87], 'last and next');
  eq(S.addMonths(D(2025, 8, 31), 6), D(2026, 2, 28), '31 Aug + 6 months = 28 Feb');
  eq(S.addMonths(D(2027, 8, 31), 6), D(2028, 2, 29), '31 Aug + 6 months = 29 Feb in a leap year');
  eq(S.addMonths(D(2026, 12, 15), -1), D(2026, 11, 15), 'months back');
  // a milestone counts from the start of its date
  const m30 = S.compute(D(2026, 11, 3), null, at(2026, 12, 3, 0, 0), null);
  eq([m30.last.label, m30.next.label], ['30 days', '60 days'], '30 days reached at 00:00 on its date');
  // every year is listed, far past the start: never a gap in the year chips
  const old = S.compute(D(1990, 1, 1), null, T, null), years = old.milestones.filter(m => /^y\d+$/.test(m.k)).map(m => +m.k.slice(1));
  check(years.length >= 45 && years.every((y, i) => y === i + 1), 'years 1..45+ without a gap', years.join());
  eq(old.next.label, '37 years', '1990 -> next is 37 years');
  for (const s of [D(2024, 2, 29), D(2026, 12, 3), D(2001, 7, 31)]) {
    const ms = S.compute(s, null, T, null).milestones;
    check(ms.every((m, i) => i === 0 || ms[i - 1].n <= m.n), `${S.iso(s)}: milestones in date order`);
  }
  const p = S.compute(D(2026, 10, 17), null, at(2026, 12, 3, 0, 0), null);
  check(Math.abs(p.next.progress - 17 / 30) < 0.002, 'progress 30 -> 60 days at day 47 is 17/30', p.next.progress);
  const fut = S.compute(D(2027, 1, 1), null, T, null);
  eq([fut.last, fut.next.label, fut.milestones.some(m => m.reached)], [null, '1 day', false], 'nothing reached before the start');
}

if (suites.includes('parse')) {
  section('parse');
  const ok = (s, want, order, what) => { const p = S.parseDate(s, order); eq(p.ok ? S.iso(p.date) : p.err, want, what || JSON.stringify(s)); };
  ok('2025-08-15', '2025-08-15'); ok('  2025-8-5 ', '2025-08-05'); ok('2025/08/15', '2025-08-15'); ok('20250815', '2025-08-15');
  ok('2025-08-15T21:30', '2025-08-15', null, 'ISO with time (old saved shape)');
  ok('15 Aug 2025', '2025-08-15'); ok('15 August 2025', '2025-08-15'); ok('August 15, 2025', '2025-08-15'); ok('Aug 15th 2025', '2025-08-15');
  ok('1st of March 2024', '2024-03-01'); ok('15 sept 2025', '2025-09-15'); ok('15.8.2025', '2025-08-15'); ok('15.08.2025.', '2025-08-15');
  ok('08/15/2025', '2025-08-15', 'dmy', 'day > 12 decides the order'); ok('03/04/2025', '2025-04-03', 'dmy', 'dmy order');
  ok('03/04/2025', '2025-03-04', 'mdy', 'mdy order'); ok('3/4/25', '2025-03-04', 'mdy', 'two-digit year');
  ok('２０２５－０８－１５'.replace('－', '-').replace('－', '-'), '2025-08-15', null, 'full-width digits');
  ok('29 Feb 2024', '2024-02-29');
  ok('29 Feb 2025', 'February 2025 has 28 days.');
  ok('31/02/2025', 'February 2025 has 28 days.', 'dmy');
  ok('2025-13-01', 'That is not a real date. Try 2025-08-15.');
  ok('', 'empty'); ok('   ', 'empty'); ok(null, 'empty');
  ok('yesterday', 'Not a date yet: try 15 Aug 2025 or 2025-08-15.');
  ok('15 Foo 2025', 'Unknown month name. Try 15 Aug 2025.');
  ok('1850-01-01', 'That is not a real date. Try 2025-08-15.');
  ok('x'.repeat(5000), 'Enter one date, like 2025-08-15.');
  const t = s => { const p = S.parseTime(s); return p.ok ? p.min : p.err; };
  eq([t(''), t('21:30'), t('9:30 pm'), t('9:30PM'), t('9pm'), t('12am'), t('12 pm'), t('0930'), t('7.15'), t('noon'), t('21h30'), t('23:59:30')],
    [null, 1290, 1290, 1290, 1260, 0, 720, 570, 435, 720, 1290, 1439], 'times as people type them');
  eq([t('24:00'), t('9:75'), t('13pm'), t('soon')], ['Hours go up to 23.', 'Minutes go up to 59.', 'With am/pm the hour is 1 to 12.', 'Enter a time like 21:30 or 9:30 pm.'], 'bad times say what works');
}

if (suites.includes('money')) {
  section('money');
  const m = s => { const p = S.parseMoney(s); return p.ok ? p.v : p.err; };
  eq([m(''), m('60'), m('12.50'), m('12,50'), m('$12.5'), m('1,500'), m('1.234,50 €'), m('1 234,50'), m('EUR 9'), m("1'000"), m('0')],
    [null, 60, 12.5, 12.5, 12.5, 1500, 1234.5, 1234.5, 9, 1000, 0], 'amounts with symbols, spaces and either separator');
  eq([m('-5'), m('abc'), m('1e12')], ['Enter an amount of 0 or more.', 'Enter an amount like 12.50.', 'Enter an amount like 12.50.'], 'refusals');
  const T = at(2026, 12, 3, 14, 5);
  const a = S.compute(D(2024, 2, 29), null, T, {amount: 1234.5, per: 'month'});
  eq([a.saved, a.savedBasis], [40900.74, {months: 33, days: 4, dayRate: 40.56}], '33 months at 1,234.50 + 4 days at 40.56 (a month is 365.2425/12 days, the day rounded to cents)');
  eq(S.compute(D(2026, 11, 3), null, T, {amount: 1234.5, per: 'month'}).saved, 1234.5, 'exactly one month = the monthly figure');
  eq(S.compute(D(2026, 11, 26), null, T, {amount: 60, per: 'week'}).saved, 60, '7 days at 60 a week = 60');
  eq(S.compute(D(2025, 12, 3), null, T, {amount: 15, per: 'day'}).saved, 5475, '365 days at 15 a day (the old page\'s figure)');
  eq(S.compute(D(2027, 1, 1), null, T, {amount: 15, per: 'day'}).saved, 0, 'nothing saved before the start');
  eq(S.compute(D(2025, 1, 1), null, T, {amount: 0, per: 'day'}).saved, undefined, 'no amount, no figure');
}

if (suites.includes('ics')) {
  section('ics');
  const r = S.compute(D(2026, 10, 17), null, at(2026, 12, 3), null);
  const ics = S.ics(r, new Date(Date.UTC(2026, 11, 3, 19, 5)), 'Alcohol; beer, wine', 'sober');
  check(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && ics.endsWith('END:VCALENDAR\r\n'), 'calendar frame, CRLF');
  check(!/[^\r]\n/.test(ics), 'every line ends in CRLF');
  const ev = ics.split('BEGIN:VEVENT').length - 1;
  eq(ev, r.milestones.filter(m => !m.reached && m.n <= r.next.n + 3653).length, 'one event per milestone in the next ten years');
  check(!ics.includes('DTSTART;VALUE=DATE:2080'), 'nothing decades away');
  check(ics.includes('DTSTART;VALUE=DATE:20261216\r\nDTEND;VALUE=DATE:20261217\r\nSUMMARY:60 days sober'), '60 days on 16 Dec, all day');
  check(ics.includes('DESCRIPTION:Alcohol\\; beer\\, wine since 2026-10-17'), 'text escaped per RFC 5545');
  check(ics.includes('DTSTAMP:20261203T190500Z'), 'DTSTAMP in UTC');
}

if (suites.includes('page')) {
  section('page');
  let up = false; try { up = (await fetch('http://localhost:8099/tools/sober_time_tracker.html')).ok; } catch (e) {}
  if (!up) console.log('  skipped: start `npx http-server -p 8099` first');
  else await pageSuite();
}

async function pageSuite() {
  let chromium; try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { console.log('  skipped: Playwright is not installed'); return; }
  const b = await chromium.launch();
  const URL = 'http://localhost:8099/tools/sober_time_tracker.html';
  const newPage = async (opts = {}) => {
    const ctx = await b.newContext({viewport: {width: 390, height: 844}, locale: opts.locale || 'en-US', timezoneId: opts.tz || 'America/New_York'});
    const p = await ctx.newPage(); const errs = [], outside = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('request', r => { if (!r.url().startsWith('http://localhost:8099/')) outside.push(r.url()); });
    await p.clock.install({time: new Date('2026-12-03T14:05:12-05:00')});
    if (opts.storage) await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, opts.storage);
    await p.goto(URL + (opts.q || ''));
    return {p, ctx, errs, outside};
  };
  const txt = (p, sel) => p.locator(sel).innerText();

  // arrival: a worked example, not stored, result and the date field both on screen
  let {p, ctx, errs, outside} = await newPage();
  eq(await txt(p, '#days'), '47', 'example: 47 days');
  check((await txt(p, '#kicker')).includes('EXAMPLE'), 'example is labelled');
  eq(await p.evaluate(() => localStorage.getItem('soberTrackers')), null, 'example not stored');
  const box = await p.locator('#date').boundingBox();
  check(box && box.y + box.height <= 844, 'date field visible without scrolling on a phone', JSON.stringify(box));
  // typing an awkward date: live result, stored, reload keeps it
  await p.fill('#date', '29 Feb 2024');
  eq(await txt(p, '#days'), '1,008', 'typed 29 Feb 2024 -> 1,008');
  eq(await txt(p, '#ymd'), '2 years, 9 months, 4 days', 'breakdown');
  check((await txt(p, '#nlbl')) === 'Next: 3 years' && (await txt(p, '#nwhen')).includes('in 87 days'), 'next milestone');
  check(await p.locator('#time').isHidden(), 'time of day folded away');
  await p.click('#addtime'); await p.fill('#time', '9:30 pm');
  eq(await txt(p, '#days'), '1,008', 'a time does not change the count');
  eq(await txt(p, '#tick'), '1,007 full days 16 h 35 min since 9:30 PM on day 0', 'clock from 9:30 pm in the same units as the count');
  await p.click('#moneyd summary'); await p.fill('#amt', '1.234,5'); await p.selectOption('#per', 'month');
  check((await txt(p, '#moneyl')) === '$40,900.74 not spent: 33 months at $1,234.50 + 4 days at $40.56', 'money line names its basis', await txt(p, '#moneyl'));
  const stored = JSON.parse(await p.evaluate(() => localStorage.getItem('soberTrackers')));
  eq([stored.length, stored[0].startTime, stored[0].startMin, stored[0].substanceId], [1, '2024-02-29', 1290, 'alcohol'], 'stored in the old key and shape');
  // error: message by the field, no stale count, input kept over reload
  await p.fill('#date', '31/02/2025');
  eq(await txt(p, '#dateh'), '…', 'no error while still typing');
  await p.waitForTimeout(1000);
  eq(await txt(p, '#dateh'), 'February 2025 has 28 days.', 'error next to the field after a pause');
  eq([await txt(p, '#days'), await txt(p, '#ymd')], ['1,008', 'Showing Feb 29, 2024 until the date is fixed.'], 'a typo keeps the last good count, labelled');
  check(await p.locator('#res.stale').count() === 1, 'and dims it');
  eq(JSON.parse(await p.evaluate(() => localStorage.getItem('soberTrackers')))[0].startTime, '2024-02-29', 'the saved date is not overwritten by the typo');
  check(await p.locator('#copy').isDisabled(), 'copy disabled on error');
  await p.reload();
  eq(await p.inputValue('#date'), '31/02/2025', 'bad input survives a reload');
  await p.fill('#date', '29 Feb 2024');
  eq(await txt(p, '#days'), '1,008', 'fixed again');
  // copy
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.click('#copy');
  eq(await p.evaluate(() => navigator.clipboard.readText()), '1,008 days sober (2 years, 9 months, 4 days) since 29 Feb 2024. That is $40,900.74 not spent.', 'copied text carries the money');
  // a second tracker, then remove and undo
  await p.click('#add2');
  eq([await txt(p, '#days'), await p.inputValue('#what'), await p.evaluate(() => document.activeElement.id)], ['0', 'other', 'custom'], 'new tracker starts today, asks for a name');
  await p.fill('#custom', 'gambling'); await p.locator('#custom').blur();
  eq([await p.inputValue('#what'), await txt(p, '#datel')], ['gambling', 'Gamble-free since'], 'a typed name from the list picks it');
  await p.selectOption('#what', 'other');
  await p.fill('#custom', 'Sugar'); await p.click('#date'); await p.keyboard.type('15 Oct 2026');
  eq(await txt(p, '#days'), '49', 'second tracker counts (a tap selects the date, typing replaces it)');
  check(!(await txt(p, '#toastt')).includes('Well done'), 'changing a date is not a milestone reached', await txt(p, '#toastt'));
  check(await p.locator('#tabs').isVisible(), 'tabs appear with two trackers');
  await p.click('#remove');
  eq(JSON.parse(await p.evaluate(() => localStorage.getItem('soberTrackers'))).length, 1, 'removed');
  await p.click('#toastb');
  eq(JSON.parse(await p.evaluate(() => localStorage.getItem('soberTrackers'))).length, 2, 'undo brings it back');
  eq(errs, [], 'no console errors'); eq(outside, [], 'no request leaves the site');
  await ctx.close();

  // the old page's saved trackers open straight away, earned milestones do not celebrate again
  const old = JSON.stringify([{id: '1796299200303', substanceId: 'alcohol', substanceName: 'Alcohol', substanceEmoji: '🍺', startTime: '2024-02-29', earnedMilestones: [1, 3, 7, 14, 30, 60, 90, 180]},
    {id: '1796299200400', substanceId: 'gambling', substanceName: 'Gambling', substanceEmoji: '🎰', startTime: '2026-11-03', earnedMilestones: [1, 3, 7, 14, 30]}]);
  ({p, ctx, errs} = await newPage({storage: {soberTrackers: old}}));
  eq(await txt(p, '#days'), '1,008', 'old tracker read');
  eq(await p.locator('#tabs .tab').count(), 3, 'both old trackers as tabs, plus add');
  check(!(await p.locator('#toast').getAttribute('class')).includes('on'), 'no celebration for what was earned before');
  await p.locator('#tabs .tab', {hasText: 'Gambling'}).click();
  eq([await txt(p, '#days'), (await txt(p, '#kicker')).trim()], ['30', 'Gambling · gamble-free for'], 'second tracker');
  eq(errs, [], 'no console errors with old data');
  await ctx.close();
  // a milestone crossed since the last visit is celebrated once
  const seen = JSON.stringify([{id: '1', substanceId: 'alcohol', startTime: '2026-11-03', earnedMilestones: [], seen: ['d1', 'd3', 'w1', 'w2']}]);
  ({p, ctx} = await newPage({storage: {soberTrackers: seen}}));
  check((await txt(p, '#toastt')).includes('30 days sober'), 'celebrates 30 days once', await txt(p, '#toastt'));
  await p.reload(); await p.waitForTimeout(100);
  check(!(await p.locator('#toast').getAttribute('class')).includes('on'), 'not again after a reload');
  await ctx.close();
  // broken storage never breaks the page and is not thrown away
  for (const bad of ['null', '{}', '"x"', '[{"substanceId":"alcohol"}]', 'not json', '[{"startTime":"2026-01-01T10:00","substanceName":"<b>X</b>"}]']) {
    ({p, ctx, errs} = await newPage({storage: {soberTrackers: bad}}));
    check(errs.length === 0 && /^\d|^Enter|^Check/.test(await txt(p, '#days')), `storage ${bad.slice(0, 30)} -> page works`, errs.join());
    if (bad === 'not json') eq(await p.evaluate(() => localStorage.getItem('soberTrackersUnreadable')), 'not json', 'unreadable data kept aside');
    if (bad.includes('<b>')) eq(await p.locator('#kicker b').count(), 0, 'stored names are text, never HTML');
    await ctx.close();
  }
  // links: open on their date without saving, Keep saves
  ({p, ctx} = await newPage({q: '?since=2026-11-03&time=21:30&what=tobacco'}));
  eq([await txt(p, '#days'), (await txt(p, '#kicker')).includes('FROM A LINK')], ['30', true], 'link opens on its date');
  eq(await p.evaluate(() => localStorage.getItem('soberTrackers')), null, 'a link stores nothing by itself');
  check((await txt(p, '#ymd')).startsWith('30 days today.'), 'a milestone day says so', await txt(p, '#ymd'));
  eq([await txt(p, '#bfrom'), await p.locator('#bar').getAttribute('aria-valuenow')], ['day 0', '50'], 'bar runs from day 0: 30 of 60');
  eq(await p.locator('.help li:visible').allInnerTexts(), ['Find a free crisis helpline in your country', 'Crisis centres worldwide (IASP)', 'Help to quit smoking (Smokefree)'], 'support links fit what was stopped');
  await p.click('#remove');
  eq(JSON.parse(await p.evaluate(() => localStorage.getItem('soberTrackers')))[0].startMin, 1290, 'Keep saves it');
  await ctx.close();
  // other zones and locales: Berlin on day 0 at noon, German date order
  ({p, ctx} = await newPage({tz: 'Pacific/Kiritimati', locale: 'de-DE'}));
  await p.fill('#date', '04.12.2026'); // 19:05 UTC is 09:05 on 4 Dec there
  eq(await txt(p, '#days'), '0', 'Kiritimati: today is day 0 (the old page refused it before 14:00)');
  await p.fill('#date', '01.02.2024');
  check((await txt(p, '#dateh')).includes('1. Februar 2024'), 'day-first in German', await txt(p, '#dateh'));
  await ctx.close();
  await b.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
