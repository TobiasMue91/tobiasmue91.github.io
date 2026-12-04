#!/usr/bin/env node
// Test suite for tools/date_calculator.html (Date Calculator: days between dates, add or subtract, business days).
//
// The page promises a day count, calendar breakdown, working-day count and added date that a stranger can trust without
// checking elsewhere, and that it reads the date they typed the way they meant it. The arithmetic lives in the page's
// DOM-free <script id="core"> block, which this suite runs in Node's vm against test/date_calculator.vectors.json:
// answers from Python's datetime, dateutil.relativedelta, numpy.busday_count/busday_offset and the `holidays`
// package, none of which share code with the page (re-make them with util/date_calculator/make_vectors.py).
//   calendar  day numbers round-trip for every day of years 1-9999; weekday, day of year and ISO week against datetime
//   between   day counts, the years/months/days breakdown with and without the end date, against relativedelta;
//             hand cases at month ends and leap days (31 Jan -> 1 Mar, 29 Feb -> 28 Feb); reversed dates are negative
//   add       adding months and years clamps to the month end exactly as relativedelta; days, weeks; out of range
//   workdays  working days in [start, end) and [start, end] against busday_count, four weekend shapes and three
//             holiday tables; a holiday on a weekend counted once; spans of 3,000 years in O(1)
//   addwork   adding working days against busday_offset rolled as Excel's WORKDAY (start not counted, result a
//             working day, 0 returns the start), negative too, with holidays; an all-weekend week is an error
//   holidays  US federal, England & Wales, Scotland, Northern Ireland and German nationwide tables, 1991-2060, every weekday holiday equal to the
//             `holidays` package; Easter against a published list; observed days that cross New Year
//   parse     what people type: ISO, timestamps, 14.03.2026, 3/14/2026, 03/04/2026 read by the reader's order and
//             flagged ambiguous, two-digit years, month names in five languages, weekdays and ordinals, full-width and
//             Arabic-Indic digits, today/tomorrow, 30 February with a plain reason, empty, junk, far too long
//   amount    the amount box: 90, -30, +2, 1,000, "3 months", "2w", "10 Werktage", half days refused, units unknown
//   format    the words under the result: 1 day, 2 days, 1 year, 0 days, thousands
//   page      (Chromium, needs `npx http-server -p 8099`) the real page on a phone: the worked example on arrival, live
//             results while typing, errors next to their field, the end-date switch, holidays with their list, add
//             mode with units and signs typed in the amount box, a dash (never an old result) while an input is
//             missing, state kept over a reload, no console errors, no request leaving the site
//
//   npm run test:datecalc                       # or: node test/date_calculator.mjs
//   node test/date_calculator.mjs parse between # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['calendar', 'between', 'add', 'workdays', 'addwork', 'holidays', 'parse', 'amount', 'format', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'date_calculator.html');
const URL_BASE = arg('url') || 'http://localhost:8099/tools/date_calculator.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; if (failures < 60) console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v);
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = arg('core') ? readFileSync(arg('core'), 'utf8') : html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const V = JSON.parse(readFileSync(join(HERE, 'date_calculator.vectors.json'), 'utf8'));
const N = s => { const [y, m, d] = s.split('-').map(Number); return C.dayNumber(y, m, d); };
const WEEKENDS = {satsun: [true, false, false, false, false, false, true], frisat: [false, false, false, false, false, true, true],
  sun: [true, false, false, false, false, false, false], none: [false, false, false, false, false, false, false]};
const holidayDays = (code, a, b) => (code ? C.holidaysBetween(code, a, b).list.map(h => h.n) : []);
const TODAY = N('2026-12-04');
const P = (s, order) => C.parseDate(s, {order: order || 'DMY', today: TODAY});
const PI = (s, order) => { const r = P(s, order); return r.error ? 'ERR' : r.empty ? 'EMPTY' : C.iso(r.n); };

async function main() {
  if (suites.includes('calendar')) {
    section('calendar');
    let bad = 0, prev = C.dayNumber(1, 1, 1) - 1;
    for (let y = 1; y <= 9999; y++) for (let m = 1; m <= 12; m++) for (let d = 1, dim = C.daysInMonth(y, m); d <= dim; d++) {
      const n = C.dayNumber(y, m, d), c = C.civil(n);
      if (n !== prev + 1 || c.y !== y || c.m !== m || c.d !== d) bad++;
      prev = n;
    }
    check(bad === 0, 'every day of years 1-9999 is one more than the day before and round-trips', `${bad} bad`);
    eq(C.dayNumber(1970, 1, 1), 0, 'the epoch is day 0');
    eq(C.dayNumber(2000, 3, 1) - C.dayNumber(2000, 2, 28), 2, '2000 is a leap year');
    eq(C.dayNumber(1900, 3, 1) - C.dayNumber(1900, 2, 28), 1, '1900 is not');
    eq(C.dayNumber(9999, 12, 31) - C.dayNumber(1, 1, 1) + 1, 3652059, 'days in years 1-9999');
    for (const [s, wd, doy, iy, iw] of V.days) {
      const n = N(s), w = C.isoWeek(n);
      check(C.weekday(n) === wd && C.dayOfYear(n) === doy && w.year === iy && w.week === iw, `weekday/day of year/ISO week of ${s}`,
        J([C.weekday(n), C.dayOfYear(n), w.year, w.week]) + ' want ' + J([wd, doy, iy, iw]));
    }
    eq([C.isoWeek(N('2026-12-31')).week, C.isoWeek(N('2027-01-01')).year, C.isoWeek(N('2027-01-01')).week], [53, 2026, 53], 'ISO week 53 of 2026 runs into 2027');
    eq([C.isoWeek(N('2024-12-30')).year, C.isoWeek(N('2024-12-30')).week], [2025, 1], '30 Dec 2024 is in week 1 of 2025');
  }

  if (suites.includes('between')) {
    section('between');
    for (const [a, b, days, ymd, ymd1] of V.pairs) {
      const r = C.between(N(a), N(b)), r1 = C.between(N(a), N(b), {includeEnd: true});
      check(r.signedDays === days, `days ${a} -> ${b}`, `got ${r.signedDays}, want ${days}`);
      check(J([r.years, r.months, r.monthDays]) === J(ymd), `breakdown ${a} -> ${b}`, J([r.years, r.months, r.monthDays]) + ' want ' + J(ymd));
      check(J([r1.years, r1.months, r1.monthDays]) === J(ymd1) && r1.days === Math.abs(days) + 1, `breakdown with end date ${a} -> ${b}`,
        J([r1.days, r1.years, r1.months, r1.monthDays]) + ' want ' + J([Math.abs(days) + 1, ...ymd1]));
      check(r.weeks * 7 + r.weekDays === r.days && r.weekDays < 7, `weeks ${a} -> ${b}`);
    }
    const hand = [
      ['2026-01-31', '2026-03-01', 29, [0, 1, 1]], ['2024-01-31', '2024-03-01', 30, [0, 1, 1]],
      ['2024-02-29', '2025-02-28', 365, [1, 0, 0]], ['2024-02-29', '2028-02-29', 1461, [4, 0, 0]],
      ['2026-03-14', '2026-03-14', 0, [0, 0, 0]], ['2025-12-31', '2026-01-01', 1, [0, 0, 1]],
      ['2026-01-01', '2026-12-31', 364, [0, 11, 30]], ['2000-01-01', '2026-12-04', 9834, [26, 11, 3]],
      ['2026-03-29', '2026-03-30', 1, [0, 0, 1]],               // a European DST change: still one day
      ['2026-11-01', '2026-11-02', 1, [0, 0, 1]],               // a US DST change
      ['0001-01-01', '9999-12-31', 3652058, [9998, 11, 30]]];
    for (const [a, b, d, ymd] of hand) { const r = C.between(N(a), N(b)); eq([r.days, r.years, r.months, r.monthDays], [d, ...ymd], `${a} -> ${b}`); }
    const back = C.between(N('2026-12-31'), N('2026-03-14'));
    eq([back.sign, back.signedDays, back.months, back.monthDays], [-1, -292, 9, 17], 'end before start is negative, breakdown of the span');
    eq(C.between(N('2026-03-14'), N('2026-03-14'), {includeEnd: true}).days, 1, 'one day when start = end and the end counts');
  }

  if (suites.includes('add')) {
    section('add');
    for (const [a, k, want] of V.addMonths) { const r = C.add(N(a), k, 'months'); check(!r.error && C.iso(r.n) === want, `${a} + ${k} months`, `got ${r.error || C.iso(r.n)}, want ${want}`); }
    eq(C.iso(C.add(N('2026-01-31'), 1, 'months').n), '2026-02-28', '31 Jan + 1 month = 28 Feb');
    eq(C.add(N('2026-01-31'), 1, 'months').clamped, true, 'and says it was clamped');
    eq(C.iso(C.add(N('2024-01-31'), 1, 'months').n), '2024-02-29', 'leap year: 29 Feb');
    eq(C.iso(C.add(N('2024-02-29'), 1, 'years').n), '2025-02-28', '29 Feb + 1 year = 28 Feb');
    eq(C.iso(C.add(N('2024-02-29'), 4, 'years').n), '2028-02-29', '29 Feb + 4 years = 29 Feb');
    eq(C.iso(C.add(N('2026-03-31'), -1, 'months').n), '2026-02-28', '31 Mar - 1 month = 28 Feb');
    eq(C.iso(C.add(N('2026-12-04'), 90, 'days').n), '2027-03-04', 'today + 90 days');
    eq(C.iso(C.add(N('2026-12-04'), -2, 'weeks').n), '2026-11-20', 'minus 2 weeks');
    eq(C.add(N('9999-12-31'), 1, 'days').error, 'range', 'past 9999 is out of range');
    eq(C.add(N('0001-01-01'), -1, 'months').error, 'range', 'before year 1 is out of range');
    eq(C.add(N('2026-01-01'), 1e9, 'years').error, 'range', 'a billion years');
    eq(C.add(N('2026-01-01'), 1.5, 'days').error, 'Whole numbers only.', 'fractions refused');
  }

  if (suites.includes('workdays')) {
    section('workdays');
    for (const [a, b, mask, code, c0, c1] of V.workdays) {
      const hol = holidayDays(code, N(a), N(b));
      const r0 = C.between(N(a), N(b), {weekend: WEEKENDS[mask], holidays: hol});
      const r1 = C.between(N(a), N(b), {weekend: WEEKENDS[mask], holidays: hol, includeEnd: true});
      check(r0.workdays === c0 && r1.workdays === c1, `working days ${a} -> ${b} ${mask} ${code}`, `got ${r0.workdays}/${r1.workdays}, want ${c0}/${c1}`);
      check(r0.workdays + r0.weekendDays + r0.holidays.length === r0.days, `kinds add up ${a} -> ${b}`);
    }
    // brute force agrees with the O(1) count on random spans and weekend shapes
    let bad = 0;
    for (let i = 0; i < 3000; i++) {
      const wk = Array.from({length: 7}, () => Math.random() < 0.3), a = TODAY - 5000 + Math.floor(Math.random() * 10000), b = a + Math.floor(Math.random() * 60);
      let brute = 0; for (let n = a; n < b; n++) if (!wk[C.weekday(n)]) brute++;
      if (brute !== C.countWeekdays(a, b, wk)) bad++;
    }
    check(bad === 0, 'O(1) weekday count equals counting one by one', `${bad} bad`);
    const xmas = C.between(N('2022-12-19'), N('2022-12-31'), {holidays: holidayDays('UK', N('2022-12-19'), N('2022-12-31'))});
    eq([xmas.workdays, xmas.holidays.map(n => C.iso(n))], [8, ['2022-12-26', '2022-12-27']], 'UK Christmas 2022: substitute days, Christmas on Sunday counted once');
    const t0 = Date.now(), huge = C.between(N('0001-01-01'), N('9999-12-31'));
    check(Date.now() - t0 < 50 && huge.workdays === 2608614, 'working days over 9,999 years, fast', `${huge.workdays} in ${Date.now() - t0} ms`);
  }

  if (suites.includes('addwork')) {
    section('addwork');
    for (const [a, k, mask, code, want] of V.addWorkdays) {
      const hol = code ? holidayDays(code, N('1990-01-01'), N('2061-12-31')) : [];
      const r = C.add(N(a), k, 'workdays', {weekend: WEEKENDS[mask], holidays: hol});
      check(!r.error && C.iso(r.n) === want, `${a} + ${k} working days ${mask} ${code}`, `got ${r.error || C.iso(r.n)}, want ${want}`);
    }
    eq(C.iso(C.add(N('2026-12-05'), 1, 'workdays').n), '2026-12-07', 'Saturday + 1 working day = Monday (Excel WORKDAY)');
    eq(C.iso(C.add(N('2026-12-05'), -1, 'workdays').n), '2026-12-04', 'Saturday - 1 working day = Friday');
    eq(C.iso(C.add(N('2026-12-05'), 0, 'workdays').n), '2026-12-05', '0 working days returns the start');
    eq(C.add(N('2026-12-05'), 3, 'workdays', {weekend: WEEKENDS.none.map(() => true)}).error.slice(0, 15), 'Every day is ma', 'all weekend is an error, not a hang');
    const t0 = Date.now(); const far = C.add(N('2000-01-03'), 1000000, 'workdays');
    check(!far.error && Date.now() - t0 < 50, 'a million working days, fast', `${far.error || C.iso(far.n)} in ${Date.now() - t0} ms`);
    eq(C.iso(far.n), C.iso(N('2000-01-03') + 1400000), 'a million working days from a Monday is 200,000 weeks');
  }

  if (suites.includes('holidays')) {
    section('holidays');
    for (const code of ['US', 'UK', 'SCT', 'NI', 'DE']) for (let y = 1991; y <= 2060; y++) {
      if (y < C.CALENDARS[code].from) continue;
      // the one known disagreement: `holidays` gives Scotland St Andrew's Day in 2006, but the Act that made it a bank
      // holiday received Royal Assent on 15 January 2007
      if (code === 'SCT' && y === 2006) { V.holidays[code][y] = V.holidays[code][y].filter(d => d !== '2006-11-30'); }
      const got = C.holidaysBetween(code, C.dayNumber(y, 1, 1), C.dayNumber(y, 12, 31)).list
        .filter(h => C.weekday(h.n) !== 0 && C.weekday(h.n) !== 6).map(h => C.iso(h.n));
      eq(got, V.holidays[code][y], `${code} ${y}`);
    }
    // Easter Sundays from the published table (e.g. timeanddate, USNO)
    const easters = {1991: '03-31', 2000: '04-23', 2008: '03-23', 2011: '04-24', 2019: '04-21', 2024: '03-31', 2025: '04-20',
      2026: '04-05', 2027: '03-28', 2038: '04-25', 2285: '03-22', 1818: '03-22', 1943: '04-25'};
    for (const [y, md] of Object.entries(easters)) eq(C.iso(C.easter(+y)), `${y}-${md}`, `Easter ${y}`);
    const cross = C.holidaysBetween('US', N('2021-12-27'), N('2021-12-31')).list.map(h => [C.iso(h.n), h.name]);
    eq(cross, [['2021-12-31', 'New Year’s Day']], 'New Year 2022 (a Saturday) is observed on Friday 31 Dec 2021');
    eq(C.holidaysBetween('US', N('1970-01-01'), N('1971-01-01')).missing, [1970, 1971], 'years without a table are reported');
  }

  if (suites.includes('parse')) {
    section('parse');
    const cases = [
      ['2026-03-14', '2026-03-14'], ['2026-3-4', '2026-03-04'], ['2026/03/14', '2026-03-14'], ['2026.03.14', '2026-03-14'],
      ['2026-03-14T09:30:00Z', '2026-03-14'], ['2026-03-14 23:59', '2026-03-14'], ['2026-03-14T23:30:00+05:30', '2026-03-14'],
      ['20260314', '2026-03-14'], ['  14.03.2026 ', '2026-03-14'], ['14.3.2026', '2026-03-14'], ['14. 3. 2026', '2026-03-14'],
      ['14.03.26', '2026-03-14'], ['14.03.99', '1999-03-14'], ['14.03.76', '2076-03-14'], ['14.03.77', '1977-03-14'], ['14.3.', '2026-03-14'],
      ['14/03/2026', '2026-03-14'], ['3/14/2026', '2026-03-14'], ['14-03-2026', '2026-03-14'],
      ['14 March 2026', '2026-03-14'], ['March 14, 2026', '2026-03-14'], ['Mar 14 2026', '2026-03-14'], ['Sat, 14 Mar 2026', '2026-03-14'],
      ['Saturday, March 14th, 2026', '2026-03-14'], ['14th of March 2026', '2026-03-14'], ['14 Sept 2026', '2026-09-14'],
      ['14. März 2026', '2026-03-14'], ['14 mars 2026', '2026-03-14'], ['14 de marzo de 2026', '2026-03-14'], ['3 dicembre 2026', '2026-12-03'],
      ['Dienstag, 1. Dezember 2026', '2026-12-01'], ['1er décembre 2026', '2026-12-01'], ['14 MARCH 2026', '2026-03-14'],
      ['14 March', '2026-03-14'], ['March 14', '2026-03-14'], ['2026 March 14', '2026-03-14'], ['14 Mar 26', '2026-03-14'],
      ['２０２６－０３－１４', '2026-03-14'], ['١٤/٠٣/٢٠٢٦', '2026-03-14'], ['14 / 03 / 2026', '2026-03-14'],
      ['2026–03–14', '2026-03-14'], ['today', '2026-12-04'], ['Tomorrow', '2026-12-05'], ['yesterday', '2026-12-03'], ['heute', '2026-12-04'],
      ['29.02.2024', '2024-02-29'], ['0001-01-01', '0001-01-01'], ['9999-12-31', '9999-12-31'], ['31 Dec 9999', '9999-12-31']];
    for (const [s, want] of cases) eq(PI(s), want, `“${s}”`);
    eq(PI('03/04/2026', 'DMY'), '2026-04-03', '03/04/2026 read day first outside the US');
    eq(PI('03/04/2026', 'MDY'), '2026-03-04', '03/04/2026 read month first in the US');
    eq(PI('3/14/2026', 'DMY'), '2026-03-14', '3/14 is month first whatever the order, because 14 is no month');
    eq(PI('14/3/2026', 'MDY'), '2026-03-14', '14/3 is day first whatever the order');
    eq(PI('03.04.2026', 'MDY'), '2026-04-03', 'a dot always means day.month');
    eq(P('03/04/2026', 'MDY').ambiguous, true, '03/04/2026 is flagged ambiguous');
    eq(P('03/04/2026', 'MDY').order, 'MDY', 'and says how it was read');
    eq(!!P('04/04/2026').ambiguous, false, '04/04 is not ambiguous');
    eq(!!P('3/14/2026').ambiguous, false, '3/14 is not ambiguous');
    eq(P('14 March').assumedYear, true, 'a missing year is assumed and says so');
    eq(P('14.03.26').twoDigitYear, true, 'a two-digit year says so');
    eq(P('').empty, true, 'empty'); eq(P('   ').empty, true, 'whitespace');
    eq(P('30.02.2026').error, 'February 2026 has 28 days.', '30 February: a plain reason');
    eq(P('2023-02-29').error, 'February 2023 has 28 days.', '29 Feb in a common year');
    eq(P('2026-13-01').error, 'There is no month 13. Months run from 1 to 12.', 'month 13');
    eq(P('31/04/2026').error, 'April 2026 has 30 days.', '31 April');
    eq(P('0000-01-01').error, 'Years from 1 to 9999 only.', 'year 0');
    for (const junk of ['banana', '14', '2026', '14//03', '1.2.3.4', 'March', 'next friday', '12:30', '2026-03', 'x'.repeat(500), '<script>'])
      check(P(junk).error, `“${junk.slice(0, 20)}” is an error`, J(P(junk)));
    check(/too long/i.test(P('9'.repeat(200)).error), 'a long paste says it is too long');
  }

  if (suites.includes('amount')) {
    section('amount');
    const A = s => { const r = C.parseAmount(s); return r.error ? 'ERR' : r.empty ? 'EMPTY' : [r.k, r.unit || null]; };
    const cases = [['90', [90, null]], [' 90 ', [90, null]], ['-30', [-30, null]], ['+2', [2, null]], ['− 7', [-7, null]],
      ['1,000', [1000, null]], ['1.000', [1000, null]], ['1 000', [1000, null]], ['10.0', [10, null]], ['0', [0, null]], ['-0', [0, null]],
      ['3 months', [3, 'months']], ['3months', [3, 'months']], ['2w', [2, 'weeks']], ['1 year', [1, 'years']], ['5 days', [5, 'days']],
      ['10 business days', [10, 'workdays']], ['10 working days', [10, 'workdays']], ['10 Werktage', [10, 'workdays']], ['6 Monate', [6, 'months']],
      ['2 Wochen', [2, 'weeks']], ['30 Tage', [30, 'days']], ['-1 yr', [-1, 'years']], ['９０', [90, null]], ['', 'EMPTY'], ['  ', 'EMPTY'],
      ['1.5', 'ERR'], ['2,5 Tage', 'ERR'], ['abc', 'ERR'], ['10 fortnights', 'ERR'], ['99999999999', 'ERR'], ['1e5', 'ERR']];
    for (const [s, want] of cases) eq(A(s), want, `amount “${s}”`);
  }

  if (suites.includes('format')) {
    section('format');
    const r = (a, b, o) => C.between(N(a), N(b), o);
    eq(C.ymdText(r('2026-03-14', '2026-03-15')), '1 day', 'one day');
    eq(C.ymdText(r('2026-03-14', '2026-03-14')), '0 days', 'zero days');
    eq(C.ymdText(r('2026-03-14', '2027-03-14')), '1 year', 'exactly a year');
    eq(C.ymdText(r('2026-03-14', '2026-12-31')), '9 months, 17 days', 'months and days');
    eq(C.ymdText(r('2000-01-01', '2026-12-04')), '26 years, 11 months, 3 days', 'all three');
    eq(C.weeksText(r('2026-03-14', '2026-12-31')), '41 weeks, 5 days', 'weeks and days');
    eq(C.weeksText(r('2026-03-14', '2026-03-28')), '2 weeks', 'whole weeks');
    eq(C.weeksText(r('2026-03-14', '2026-03-17')), '3 days', 'under a week');
    eq(C.plural(3652058, 'day'), '3,652,058 days', 'thousands separator');
  }

  if (suites.includes('page')) await pageSuite();

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

async function pageSuite() {
  section('page');
  let chromium;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { console.log('  skip: no playwright'); return; }
  try { const r = await fetch(URL_BASE); if (!r.ok) throw 0; } catch { console.log(`  skip: no server at ${URL_BASE} (npx http-server -p 8099)`); return; }
  const browser = await chromium.launch();
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    locale: 'en-GB', timezoneId: 'Europe/Berlin', permissions: ['clipboard-read', 'clipboard-write']});
  const page = await context.newPage();
  const errors = [], outside = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { const u = new URL(r.url()); if (u.hostname !== 'localhost') outside.push(r.url()); });
  await page.clock.setFixedTime(new Date('2026-12-04T10:00:00+01:00'));
  await page.goto(URL_BASE);
  const text = sel => page.locator(sel).innerText();
  const hero = () => text('#hero');

  // arrival: the worked example is filled and answered, above the fold
  check(/\d/.test(await hero()), 'a result on arrival', await hero());
  const box = await page.locator('#hero').boundingBox();
  check(box && box.y + box.height < 844, 'the result is above the fold on a phone', J(box));
  eq(await page.locator('#start').inputValue(), '4 Dec 2026', 'the example starts today');

  // live results while typing
  await page.fill('#start', '14.03.2026'); await page.fill('#end', '31.12.2026');
  eq(await hero(), '292 days', '14 Mar -> 31 Dec 2026');
  check((await text('#ymd')).includes('9 months, 17 days'), 'breakdown shown', await text('#ymd'));
  eq(await text('#startEcho'), 'Sat, 14 Mar 2026', 'echo shows how the start was read, with its weekday');

  // the end date switch
  await page.locator('#incEnd').check();
  eq(await hero(), '293 days', 'including the end date adds one');
  await page.locator('#incEnd').uncheck();

  // errors appear next to their field, the result keeps its place
  const before = await page.locator('#hero').boundingBox();
  await page.fill('#end', '30.02.2026');
  check((await text('#endEcho')).includes('February 2026 has 28 days'), 'error next to the end field', await text('#endEcho'));
  const after = await page.locator('#hero').boundingBox();
  check(Math.abs(before.y - after.y) < 1, 'no layout jump on error', J([before.y, after.y]));
  await page.fill('#end', '31.12.2026');

  // holidays
  check(await page.locator('#cal').isVisible(), 'the holiday country is chosen right under the result');
  check(await page.locator('#weekend').isHidden(), 'weekend and extra days are folded away by default');
  await page.selectOption('#cal', 'DE');
  check((await text('#holHint')).includes('State holidays') || (await text('#holHint')).includes('state holidays'), 'Germany says it is nationwide only');
  check(/business days/.test(await text('#work')), 'business days shown', await text('#work'));
  const workDE = await text('#work');
  check(/^2\d\d business days/.test(workDE), 'German business days 14 Mar -> 31 Dec 2026', workDE);
  await page.click('#settingsSum');
  check((await page.locator('#holList').innerText()).includes('German Unity Day'), 'the holidays counted are listed');
  await page.fill('#custom', '6.1.2026\n02.11.2026\nnot a date');
  check(/^201 business days/.test(await text('#work')), 'an extra day off on a weekday is added to the country list', await text('#work'));
  check((await text('#customErr')).includes('not a date'), 'an unreadable extra day is named');
  await page.fill('#custom', '');

  // add mode
  await page.click('#tabAdd');
  await page.fill('#addStart', '31.01.2026'); await page.fill('#amount', '1 month');
  check((await hero()).includes('28 February 2026'), '31 Jan + 1 month', await hero());
  check((await text('#addNote')).toLowerCase().includes('last day'), 'clamping is explained', await text('#addNote'));
  await page.fill('#amount', '10 business days');
  check((await hero()).length > 5, 'business days added', await hero());

  await page.locator('#amount').blur();
  eq([await page.locator('#amount').inputValue(), await page.locator('#unit').inputValue()], ['10', 'workdays'], 'a typed unit moves to the unit list');
  await page.fill('#amount', '-5'); await page.locator('#amount').blur();
  eq([await page.locator('#amount').inputValue(), await page.locator('#opSub').getAttribute('aria-pressed')], ['5', 'true'], 'a typed minus flips the switch to subtract');
  await page.click('#opAdd'); await page.fill('#amount', '10');

  // kept over reload
  await page.reload();
  eq([await page.locator('#amount').inputValue(), await page.locator('#unit').inputValue()], ['10', 'workdays'], 'amount and unit kept over a reload');
  await page.fill('#addStart', '');
  eq(await hero(), 'Enter a date', 'no stale result when the date is cleared: the hero says what is missing');

  check(errors.length === 0, 'no console errors', J(errors));
  check(outside.length === 0, 'no request leaves the site', J(outside));
  await browser.close();
}

main();
