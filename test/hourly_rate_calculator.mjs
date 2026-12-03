#!/usr/bin/env node
// Test suite for tools/hourly_rate_calculator.html (Hourly Rate Calculator).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises a total a freelancer can
// put on an invoice without checking it: rate x time, plus a tax or fee, or worked back to the rate or
// the hours. Expected values are worked out by hand or by an independent integer oracle (cents x minutes,
// rounded half away from zero), never by the page: the classic float traps (1.005, 2.675, 0.115),
// the currency's minor unit from ISO 4217 (JPY 0, KWD 3), lines that must add up (subtotal + tax = total,
// with the tax on the rounded subtotal), and what people type: decimal commas, thousands separators,
// symbols and codes, 8:30, 8h 30m, 90 min, timesheet lists, billing increments rounded up per entry.
// Also the old page's copy text and .txt invoice line for line, and its saved `clients` / `history`.
//
//   node test/hourly_rate_calculator.mjs                # everything
//   node test/hourly_rate_calculator.mjs money time     # named suites only
//
// Suites: money, time, compute, oracle, solve, format, export, saves, links.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'hourly_rate_calculator.html');
const ALL = ['money', 'time', 'compute', 'oracle', 'solve', 'format', 'export', 'saves', 'links'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const sp = x => String(JSON.stringify(x)).replace(/[\u00a0\u202f]/g, ' ');
const eq = (got, want, what) => check(sp(got) === sp(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, URLSearchParams, Intl, BigInt, Date};
vm.runInNewContext(src, ctx);
const H = ctx.module.exports;

// a fraction as a plain decimal string with up to 8 places, for comparing
const dec = f => f ? H.minorStr(H.roundTo(f, 8), 8).replace(/\.?0+$/, '') : null;
const money = (s, o) => { const p = H.parseMoney(s, o); return p.v ? dec(p.v) : p.empty ? 'empty' : 'error'; };
const hours = (s, step) => { const p = H.parseTime(s, step); return p.v ? dec(p.v) : p.empty ? 'empty' : p.error; };
const run = o => H.compute(Object.assign({solve: 'total', cur: 'USD', locale: 'en-US'}, o));
const lines = o => { const r = run(o); if (!r.ok) return {errors: r.errors, missing: r.missing}; const v = H.view(r, 'en-US'); return [v.subtotal, v.tax, v.total]; };

if (suites.includes('money')) {
  section('money: what people type as a rate or an amount');
  const cases = [
    ['85', '85'], ['85.50', '85.5'], ['85,50', '85.5'], ['85,5', '85.5'], [' 85 ', '85'], ['0', '0'], ['.5', '0.5'], [',5', '0.5'],
    ['1,234.56', '1234.56'], ['1.234,56', '1234.56'], ["1'234.50", '1234.5'], ['1 234,50', '1234.5'], ['1 234,50', '1234.5'],
    ['1,234,567.89', '1234567.89'], ['1.234.567,89', '1234567.89'], ['1,234', '1234'], ['1.234', '1.234'], ['12,345', '12345'],
    ['1,2345', '1.2345'], ['0,123', '0.123'],
    ['$85', '85'], ['$85/h', '85'], ['85 $/hr', '85'], ['85 €', '85'], ['€ 92,50', '92.5'], ['EUR 85', '85'], ['85 eur', '85'], ['85 per hour', '85'],
    ['85/hour', '85'], ['£40 an hour', '40'], ['60k', '60000'], ['1.5k', '1500'], ['CHF 120.-', 'error'], ['R$ 50', '50'], ['¥5000', '5000'],
    ['-5', '-5'], ['(50)', '-50'], ['abc', 'error'], ['', 'empty'], ['   ', 'empty'], ['€', 'error'], ['1,2,3', 'error'], ['1.2.3,4.5', 'error'],
    ['85..5', 'error'], ['1e12', 'error'], ['12abc', 'error'], ['1,23,456', 'error'],
    ['123456789012345678901234567890', '123456789012345678901234567890']
  ];
  for (const [s, want] of cases) eq(money(s), want, `money ${JSON.stringify(s)}`);
  // a lone separator with three digits: thousands in the writer's convention
  eq(money('1.234', {decComma: true}), '1234', '1.234 in a decimal-comma locale is 1234');
  eq(money('1,234', {decComma: true}), '1.234', '1,234 in a decimal-comma locale is 1.234');
  eq(money('1,50', {decComma: false}), '1.5', '1,50 is always one and a half');
  // symbols switch the currency only when they name a different one
  const cur = (s, c) => H.parseMoney(s, {cur: c}).cur;
  eq([cur('€85', 'USD'), cur('85 €', 'EUR'), cur('$85', 'EUR'), cur('$85', 'CAD'), cur('$85', 'AUD'), cur('85 CHF', 'USD'), cur('£40', 'USD'),
    cur('R$ 50', 'USD'), cur('¥5000', 'USD'), cur('kr 500', 'USD'), cur('kr 500', 'NOK'), cur('85', 'GBP'), cur('A$85', 'USD'), cur('85 chf', 'EUR')],
  ['EUR', null, 'USD', null, null, 'CHF', 'GBP', 'BRL', 'JPY', 'SEK', null, null, 'AUD', 'CHF'], 'currency switches');
  // percentages
  const pct = s => { const p = H.parsePercent(s); return p.v ? dec(p.v) : p.empty ? 'empty' : p.error; };
  eq(['19', '19%', '19 %', '7,5', '7.5', '0', '-10', '-100', '-101', '150', 'abc', '', '19 percent'].map(pct),
    ['19', '19', '19', '7.5', '7.5', '0', '-10', '-100', 'low', '150', 'bad', 'empty', '19'], 'percentages');
}

if (suites.includes('time')) {
  section('time: hours as people write them');
  const cases = [
    ['8', '8'], ['7.5', '7.5'], ['7,5', '7.5'], ['0.25', '0.25'], ['8:30', '8.5'], ['8:05', '8.08333333'], ['0:01', '0.01666667'], [':30', '0.5'], ['8:', '8'],
    ['1:02:03', '1.03416667'], ['10:00:00', '10'], ['8h', '8'], ['8 h', '8'], ['8h 30m', '8.5'], ['8h30', '8.5'], ['8h30m', '8.5'], ['8 hrs 30 mins', '8.5'],
    ['8 hours 30 minutes', '8.5'], ['90 min', '1.5'], ['90m', '1.5'], ['45 minutes', '0.75'], ['1.5 hours', '1.5'], ['1,5 h', '1.5'], ['30s', '0.00833333'],
    ['1h 1m 1s', '1.01694444'], ['2 Std', '2'], ['2 Stunden 15 Minuten', '2.25'], ['0', '0'], ['0:00', '0'], ['  8:30  ', '8.5'], ['8H 30M', '8.5'],
    // lists: new lines, "+", ";", ", " and "and"
    ['2:15, 1:45', '4'], ['2:15\n3h 40m\n1,5\n0:50', '8.25'], ['1 + 2', '3'], ['1;2;3', '6'], ['2 and 3', '5'], ['2:15\r\n1:45', '4'], ['8:30\n\n', '8.5'],
    ['7,5, 1', '8.5'], ['Mon 2:15 / Tue 3h40 / Wed 1,5 / Thu 50min', '8.25'], ['Mon: 2:15\nTue: 1:45', '4'], ['design review – 1:30', '1.5'],
    ['Monday 8', '8'], ['week one: 10h', '10'], ['2:15 | 1:45', '4'], ['h 8', 'bad'], ['abc 8 x', 'bad'],
    // what is refused, and why
    ['8:90', 'minutes'], ['8:60', 'minutes'], ['8:5:70', 'seconds'], ['8:030', 'minutes'], ['-1', 'negative'], ['-1:30', 'negative'], ['abc', 'bad'],
    ['8 x', 'unit'], ['8h 2h', 'bad'], ['8 9', 'bad'], [':', 'bad'], ['', 'empty'], ['   ', 'empty'], ['1e3', 'unit'], ['8:30 + abc', 'bad'],
    ['1000000000:00', '1000000000']
  ];
  for (const [s, want] of cases) eq(hours(s), want, `time ${JSON.stringify(s)}`);
  // the bad entry is named
  const bad = H.parseTime('2:15\n8:90\n1,5');
  eq([bad.index, bad.at, bad.entries], [2, '8:90', 3], 'the faulty entry is located');
  // billing increments round each entry up on its own
  eq(hours('0:07\n0:01', 15), '0.5', '7 min and 1 min billed in 15-min steps = 30 min');
  eq(hours('0:07', 6), '0.2', '7 min in 6-min steps = 12 min');
  eq(hours('0:15', 15), '0.25', 'an exact step stays');
  eq(hours('0:00:30', 1), '0.01666667', '30 s rounds up to 1 min');
  eq(hours('0', 15), '0', 'zero stays zero');
  eq(hours('1:01', 60), '2', '1:01 in hour steps = 2 h');
  eq(hours('0:07\n0:01', 0), '0.13333333', 'no rounding without a step');
  const r = H.parseTime('0:07\n0:01', 15);
  eq([dec(r.worked), r.rounded, r.entries], ['0.13333333', true, 2], 'worked time is kept beside billed time');
}

if (suites.includes('compute')) {
  section('compute: totals, rounding, tax');
  // hand-checked: 425.00 + 10 % = 42.50
  eq(lines({rate: '50', time: '8:30', tax: '10'}), ['$425.00', '$42.50', '$467.50'], '50 x 8:30 + 10 %');
  eq(lines({rate: '50', time: '8'}), ['$400.00', '$0.00', '$400.00'], '50 x 8');
  // 75.5 x 8.25 = 622.875 -> 622.88 (half up); 19 % of 622.88 = 118.3472 -> 118.35; the old page showed 741.22, which did not add up
  eq(lines({rate: '75.5', time: '8:15', tax: '19'}), ['$622.88', '$118.35', '$741.23'], '75.50 x 8:15 + 19 % adds up');
  // 92.50 x 8.25 = 763.125 -> 763.13; 19 % = 144.9947 -> 144.99
  eq(lines({rate: '92,50', time: '2:15\n3h 40m\n1,5\n0:50', tax: '19'}), ['$763.13', '$144.99', '$908.12'], 'timesheet at 92,50 + 19 %');
  // 33.333 x 3 = 99.999 -> 100.00; 7.5 % = 7.50
  eq(lines({rate: '33.333', time: '3', tax: '7.5'}), ['$100.00', '$7.50', '$107.50'], '33.333 x 3 + 7.5 %');
  // float traps: 1.005, 2.675, 0.115 are below the half in binary floating point, exactly on it in decimal
  eq(lines({rate: '1.005', time: '1'})[2], '$1.01', '1.005 -> 1.01');
  // the rate is shown as typed, so the line reads true: 3 h x $33.333 = $100.00, not 3 h x $33.33
  const rv = o => H.view(run(o), 'en-US').rate;
  eq([rv({rate: '33.333', time: '3'}), rv({rate: '50', time: '1'}), rv({rate: '0.001', time: '1'}), rv({rate: '1.23456789', time: '1'}), rv({rate: '1000', time: '1'})],
    ['$33.333', '$50.00', '$0.001', '$1.234568', '$1,000.00'], 'rate shown at the precision typed (up to 6 places)');
  eq(H.copyText(run({rate: '33.333', time: '3'})).includes('Rate: $33.333/hr'), true, 'copy text keeps the typed rate');
  eq(lines({rate: '2.675', time: '1'})[2], '$2.68', '2.675 -> 2.68');
  eq(lines({rate: '0.115', time: '1'})[2], '$0.12', '0.115 -> 0.12');
  eq(lines({rate: '0.005', time: '1'})[2], '$0.01', '0.005 -> 0.01');
  eq(lines({rate: '0.0049', time: '1'})[2], '$0.00', '0.0049 -> 0.00');
  eq(lines({rate: '10', time: '0:01', tax: ''})[2], '$0.17', '10 x 1 min = 0.1667 -> 0.17');
  eq(lines({rate: '1.10', time: '3'})[2], '$3.30', '1.10 x 3 = 3.30 (float gives 3.3000000000000003)');
  eq(lines({rate: '0.1', time: '0.2', tax: ''})[2], '$0.02', '0.1 x 0.2');
  // tax is worked on the rounded subtotal: 0.125 x 1 = 0.13; 50 % of 0.13 = 0.065 -> 0.07; total 0.20
  eq(lines({rate: '0.125', time: '1', tax: '50'}), ['$0.13', '$0.07', '$0.20'], 'tax on the rounded subtotal');
  // discounts and edge percentages
  eq(lines({rate: '50', time: '8', tax: '-10'}), ['$400.00', '-$40.00', '$360.00'], '-10 % is a discount');
  eq(lines({rate: '50', time: '8', tax: '100'}), ['$400.00', '$400.00', '$800.00'], '100 %');
  eq(lines({rate: '50', time: '8', tax: '-100'}), ['$400.00', '-$400.00', '$0.00'], '-100 %');
  eq(lines({rate: '50', time: '8', tax: '0'}), ['$400.00', '$0.00', '$400.00'], '0 %');
  eq(lines({rate: '50', time: '8', tax: '-101'}).errors.tax !== undefined, true, '-101 % refused');
  // zero and huge
  eq(lines({rate: '0', time: '8'})[2], '$0.00', 'rate 0');
  eq(lines({rate: '50', time: '0'})[2], '$0.00', 'time 0');
  eq(lines({rate: '1000000000', time: '1000000'})[2], '$1,000,000,000,000,000.00', 'a quadrillion, exact');
  eq(lines({rate: '123456789.99', time: '9999:59'})[2], '$1,234,565,842,286.83', 'large values exact (123456789.99 x 9999.98333…, checked with Python fractions)');
  // minor units from ISO 4217
  const cur = (c, rate, time, tax) => { const r = run({rate, time, tax, cur: c}); return H.view(r, 'en-US').total; };
  eq(cur('JPY', '1234', '1.5'), '¥1,851', 'JPY has no decimals');
  eq(cur('JPY', '1001', '0.5'), '¥501', 'JPY 500.5 -> 501');
  eq(cur('KWD', '10.5', '1:20'), 'KWD 14.000', 'KWD has three decimals');
  eq(cur('KWD', '1.0005', '1'), 'KWD 1.001', 'KWD rounds at the third decimal');
  eq(cur('EUR', '92.50', '8.25', '19'), '€908.12', 'EUR');
  // the old page's samples whose answer changes, on purpose
  eq(lines({rate: '50', time: '50,5'})[2], '$2,525.00', '50,5 h is fifty and a half (old page: $2,500.00)');
  eq(lines({rate: '50', time: '8,5'})[2], '$425.00', '8,5 h (old page: $400.00)');
  eq(lines({rate: '50', time: '1:2:3'})[2], '$51.71', '1:02:03 counts the seconds (old page ignored them: $51.67)');
  eq(lines({rate: '50', time: '12abc'}).errors.time !== undefined, true, '12abc is refused (old page: 12 h)');
  eq(lines({rate: '50', time: '8:90'}).errors.time, 'Minutes after the colon go from 00 to 59. Did you mean 9:30?', '8:90 is refused with a suggestion (old page: 9.5 h)');
  eq(lines({rate: '-50', time: '8'}).errors.rate, 'A rate can’t be negative.', 'negative rate refused');
  eq(lines({rate: '50', time: '-8'}).errors.time, 'Time can’t be negative.', 'negative time refused');
  eq(lines({rate: '', time: '8'}).missing, ['rate'], 'empty rate is missing, not an error');
  eq(lines({rate: '', time: ''}).missing, ['rate', 'time'], 'both missing');
  eq(lines({rate: '50', time: '2:15\n8:90\n1,5'}).errors.time, 'Entry 2 (“8:90”): Minutes after the colon go from 00 to 59.', 'list error names the entry');
  eq(lines({rate: '50', time: '8 x'}).errors.time, '“x” isn’t a time unit. Use h, min or s.', 'unknown unit named');
  // currency typed into the rate asks for a switch
  eq(run({rate: '€85', time: '1'}).switchTo, 'EUR', 'switch to EUR');
  eq(run({rate: '$85', time: '1', cur: 'CAD'}).switchTo, undefined, '$ keeps CAD');
  // rounding is reported only when it changed something
  eq([run({rate: '50', time: '8:30', tax: '10'}).exact, run({rate: '75.5', time: '8:15', tax: '19'}).exact, run({rate: '10', time: '0:01'}).exact], [true, false, false], 'exact flag');
}

if (suites.includes('oracle')) {
  section('oracle: 5,000 random lines against integer arithmetic');
  // independent oracle: rate in cents, time in minutes, tax in basis points; round half away from zero in integers
  let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const half = (num, den) => (2n * num + den) / (2n * den);
  let bad = 0;
  for (let i = 0; i < 5000; i++) {
    const cents = BigInt(rnd(50000)), mins = BigInt(rnd(6000)), bp = BigInt(rnd(3000));
    const sub = half(cents * mins, 60n), tax = half(sub * bp, 10000n), total = sub + tax;
    const rate = H.minorStr(cents, 2), time = (mins / 60n) + ':' + String(mins % 60n).padStart(2, '0'), pct = H.minorStr(bp, 2);
    const r = run({rate: i % 2 ? rate.replace('.', ',') : rate, time, tax: pct});
    if (!r.ok || r.subtotalMinor !== sub || r.taxMinor !== tax || r.totalMinor !== total || r.subtotalMinor + r.taxMinor !== r.totalMinor) {
      if (bad++ < 5) console.log(`  oracle: ${rate} x ${time} + ${pct} % -> got ${r.subtotalMinor}/${r.taxMinor}/${r.totalMinor}, want ${sub}/${tax}/${total}`);
    }
  }
  check(bad === 0, `oracle agrees on all 5,000 (${bad} differ)`);
}

if (suites.includes('solve')) {
  section('solve: work back to the rate or the hours');
  const rate = o => { const r = run(Object.assign({solve: 'rate'}, o)); return r.ok ? H.view(r, 'en-US').rate : r.errors; };
  const hrs = o => { const r = run(Object.assign({solve: 'hours'}, o)); if (!r.ok) return r.errors; const v = H.view(r, 'en-US'); return [v.duration, H.decimal(r.hours, 2, 'en-US'), r.hoursExactMinutes]; };
  eq(rate({amount: '1,200', time: '30'}), '$40.00', '1,200 over 30 h');
  eq(rate({amount: '1000', time: '3'}), '$333.33', '1000 over 3 h = 333.333…');
  eq(rate({amount: '2000', time: '3'}), '$666.67', '2000 over 3 h = 666.666…');
  eq(rate({amount: '2.800', time: '30'}), '$0.09', '2.800 in an English browser is 2.8');
  eq(rate({amount: '2800', time: '7:30'}), '$373.33', '2800 over 7.5 h');
  eq(rate({amount: '2.800', time: '30', locale: 'de-DE'}), '$93.33', 'from someone who writes decimal commas, 2.800 is 2800');
  eq(rate({amount: '100', time: '0'}), {time: 'Time must be more than zero to work out a rate.'}, 'zero time');
  eq(rate({amount: '-100', time: '1'}), {amount: 'An amount can’t be negative.'}, 'negative amount');
  eq(rate({amount: '0', time: '5'}), '$0.00', 'nothing over 5 h');
  eq(rate({amount: '1200', time: '30', rate: 'garbage'}), '$40.00', 'the rate field is ignored when solving for the rate');
  // an amount that includes tax: 1200 / 1.19 = 1008.4033… -> 1008.40 before tax, 191.60 tax; / 30 h = 33.6133… -> 33.61
  const t = run({solve: 'rate', amount: '1200', time: '30', tax: '19'});
  eq([H.minorStr(t.totalMinor, 2), H.minorStr(t.subtotalMinor, 2), H.minorStr(t.taxMinor, 2), H.view(t, 'en-US').rate], ['1200.00', '1008.40', '191.60', '$33.61'], 'tax taken out of the amount first');
  eq(rate({amount: '2.800', time: '30', tax: '19', locale: 'de-DE'}), '$78.43', '2800 incl. 19 % over 30 h = 2352.94 / 30');
  eq(hrs({amount: '1190', rate: '50', tax: '19'}), ['20 h', '20.00', true], '1190 incl. 19 % at 50/h = 20 h');
  eq(rate({amount: '100', time: '1', tax: '-100'}), {tax: 'A discount can’t be more than 100 %.'}, 'nothing left before a 100 % discount');
  eq(hrs({amount: '2000', rate: '85'}), ['23 h 32 min', '23.53', false], '2000 at 85/h = 23.529… h');
  eq(hrs({amount: '1000', rate: '50'}), ['20 h', '20.00', true], '1000 at 50/h = 20 h');
  eq(hrs({amount: '100', rate: '80'}), ['1 h 15 min', '1.25', true], '100 at 80/h');
  eq(hrs({amount: '100', rate: '0'}), {rate: 'A rate of zero can’t buy any hours.'}, 'rate zero');
  eq(hrs({amount: '1', rate: '7'}), ['9 min', '0.14', false], '1 at 7/h = 8.57 min -> 9 min');
  const r = run({solve: 'rate', amount: '1000', time: '3'});
  eq([H.minorStr(r.subtotalMinor, 2), H.minorStr(r.taxMinor, 2), H.minorStr(r.totalMinor, 2)], ['1000.00', '0.00', '1000.00'], 'the amount is the total when solving for the rate');
}

if (suites.includes('format')) {
  section('format');
  eq(H.money(46750n, 'USD', 'en-US'), '$467.50', 'en-US');
  eq(H.money(46750n, 'EUR', 'de-DE'), '467,50 €', 'de-DE');
  eq(H.money(-4000n, 'USD', 'en-US'), '-$40.00', 'negative');
  eq(H.money(100000000000000000n, 'USD', 'en-US'), '$1,000,000,000,000,000.00', 'huge, exact');
  eq(H.duration(H.F(17n, 2n)), '8 h 30 min', '8.5 h');
  eq(H.duration(H.F(0n)), '0 min', 'zero');
  eq(H.duration(H.F(3723n, 3600n)), '1 h 2 min 3 s', 'seconds');
  eq(H.duration(H.F(10000n)), '10,000 h', 'thousands of hours');
  eq(H.duration(H.F(1n, 7200n)), '1 s', 'half a second rounds to a second');
  eq(H.currencyFor('de-DE'), 'EUR', 'de-DE -> EUR');
  eq(H.currencyFor('en-GB'), 'GBP', 'en-GB -> GBP');
  eq(H.currencyFor('en'), 'USD', 'no region -> USD');
  eq(H.currencyFor('fr-CA'), 'CAD', 'fr-CA -> CAD');
  eq([H.digitsOf('USD'), H.digitsOf('JPY'), H.digitsOf('KWD')], [2, 0, 3], 'minor units');
}

if (suites.includes('export')) {
  section('export: the old page’s copy text and .txt invoice, line for line');
  const r = run({rate: '50', time: '8:30', tax: '10'});
  eq(H.copyText(r, {notes: 'note A'}), 'BILLING CALCULATION\nClient: N/A\nHours: 8.50\nRate: $50.00/hr\nSubtotal: $425.00\nTax (10%): $42.50\nTOTAL: $467.50\nNotes: note A', 'copy text');
  eq(H.copyText(run({rate: '50', time: '8'}), {client: 'Acme Corp', date: 'Just now'}), 'BILLING CALCULATION\nClient: Acme Corp\nDate: Just now\nHours: 8.00\nRate: $50.00/hr\nSubtotal: $400.00\nTOTAL: $400.00', 'copy text of a log entry, no tax, no notes');
  eq(H.copyText(run({rate: '50', time: '1', tax: '7.5'})).includes('Tax (7.5%): $3.75'), true, 'decimal tax rate');
  const eqs = '='.repeat(50), dash = '-'.repeat(50);
  eq(H.invoiceText(r, {client: 'Acme Corp', notes: 'note A', generated: '12/3/2026, 7:13:38 PM'}),
    'INVOICE CALCULATION\n' + eqs + '\n\nGenerated: 12/3/2026, 7:13:38 PM\nClient: Acme Corp\n\nCALCULATION DETAILS\n' + dash + '\nHours Worked: 8.50\nHourly Rate: $50.00\nSubtotal: $425.00\nTax/Fee (10%): $42.50\n\nTOTAL AMOUNT: $467.50\n\nNOTES\n' + dash + '\nnote A\n\n' + eqs + '\nGenerated by Hourly Rate Calculator\n', 'invoice text');
  eq(H.invoiceText(run({rate: '50', time: '8'}), {generated: 'x'}).includes('Client: N/A\n') && !H.invoiceText(run({rate: '50', time: '8'}), {}).includes('NOTES'), true, 'invoice without client, tax or notes');
  eq(H.invoiceName('Acme Corp', 1796325218782), 'invoice-Acme-Corp-1796325218782.txt', 'invoice file name');
  eq(H.invoiceName('', 1), 'invoice-N_A-1.txt', 'no client');
  eq(H.invoiceName('A/B: "C"', 1), 'invoice-A_B_-_C_-1.txt', 'unsafe characters');
  const csv = H.csv([{date: '2026-12-03T10:00:00.000Z', client: 'Acme, Inc', time: '8:30', hours: 8.5, rate: 50, cur: 'EUR', subtotal: 425, taxRate: 19, taxAmount: 80.75, total: 505.75, notes: '=HYPERLINK("x")'}]);
  eq(csv, 'date,client,time,hours,rate,currency,subtotal,tax_percent,tax,total,notes\r\n2026-12-03T10:00:00.000Z,"Acme, Inc",8:30,8.5,50,EUR,425,19,80.75,505.75,"\'=HYPERLINK(""x"")"\r\n', 'CSV quoting and formula guard');
  eq(H.csv([{date: 'd', client: 'c', hours: 1, rate: 1, subtotal: -5, taxRate: -10, taxAmount: 0.5, total: -4.5, notes: '-'}]).split('\r\n')[1], "d,c,,1,1,USD,-5,-10,0.5,-4.5,'-", 'negative numbers stay numbers');
}

if (suites.includes('saves')) {
  section('saves: the old page’s clients and history');
  const oldClients = JSON.stringify([{id: 1796325217734, name: 'Acme Corp', rate: 75.5}, {id: 2, name: '', rate: 10}, {id: 3, name: 'Zero', rate: 0}, 'junk']);
  const oldHistory = JSON.stringify([
    {id: 1796325218087, date: '2026-12-03T19:13:38.087Z', client: 'Acme Corp', rate: 75.5, hours: 8.25, taxRate: 19, subtotal: 622.875, taxAmount: 118.34625, total: 741.22125, notes: 'Sprint 1 work'},
    {id: 5, date: '2026-12-02T10:00:00.000Z', client: 'No Client', rate: 50, hours: 2, taxRate: 0, subtotal: 100, taxAmount: 0, total: 100, notes: ''},
    {id: 6, rate: 'x', hours: 1}, null]);
  const m = H.migrate(oldClients, oldHistory);
  eq(m.clients.map(c => [c.name, c.rate, c.cur]), [['Acme Corp', 75.5, 'USD'], ['Zero', 0, 'USD']], 'clients kept, nameless dropped, USD assumed');
  eq(m.history.length, 2, 'unreadable entries dropped');
  const e = m.history[0];
  eq([e.client, e.rate, e.hours, e.taxRate, e.subtotal, e.taxAmount, e.total, e.notes, e.cur, e.id, e.date],
    ['Acme Corp', 75.5, 8.25, 19, 622.88, 118.35, 741.23, 'Sprint 1 work', 'USD', 1796325218087, '2026-12-03T19:13:38.087Z'], 'old entry recomputed so its lines add up');
  eq(H.migrate('{not json', '[[[').history, [], 'corrupt storage gives an empty log, not a dead page');
  eq(H.migrate(null, null), {clients: [], history: []}, 'nothing saved');
  eq(H.migrate('[]', JSON.stringify(Array.from({length: 106}, (_, i) => ({id: i, date: 'd', client: 'c', rate: 1, hours: 1})))).history.length, 100, 'capped at 100');
  // new entries keep the old shape plus cur and time
  const r = run({rate: '92,50', time: '7:45', tax: '19', cur: 'EUR'});
  const n = H.entryFrom(r, {id: 1, date: 'd', client: 'Acme', notes: 'n', time: '7:45'});
  eq(n, {id: 1, date: 'd', client: 'Acme', rate: 92.5, hours: 7.75, taxRate: 19, subtotal: 716.88, taxAmount: 136.21, total: 853.09, notes: 'n', cur: 'EUR', time: '7:45'}, 'entry shape');
  eq(H.migrateEntry(n), n, 'a new entry reads back unchanged');
  // totals never mix currencies; the average rate is before tax
  const s = H.summary([...m.history, n]);
  eq(s.byCurrency.map(g => [g.cur, H.minorStr(g.totalMinor, 2), H.decimal(g.hours, 2, 'en-US'), H.minorStr(g.avgMinor, 2), g.count]),
    [['USD', '841.23', '10.25', '70.52', 2], ['EUR', '853.09', '7.75', '92.50', 1]], 'totals by currency, average before tax');
  eq(s.byClient.map(g => g.client + ' ' + g.cur), ['Acme EUR', 'Acme Corp USD', 'No Client USD'], 'by client, largest first');
  // search
  eq([H.matches(m.history[1], '$100', 'en-US'), H.matches(m.history[0], 'sprint', 'en-US'), H.matches(m.history[0], 'acme', 'en-US'), H.matches(m.history[0], 'zzz', 'en-US'), H.matches(m.history[0], '  ', 'en-US')],
    [true, true, true, false, true], 'search by amount, note, client');
}

if (suites.includes('links')) {
  section('links: only what the person asked to share');
  const q = H.fromQuery('?rate=85&hours=8:30&tax=19&cur=eur');
  eq([q.rate, q.time, q.tax, q.cur], ['85', '8:30', '19', 'EUR'], 'read a link');
  eq(H.fromQuery('?solve=hours&amount=2000&rate=85&step=15'), Object.assign(Object.create(null), {rate: '85', amount: '2000', solve: 'hours', step: 15}) && {rate: '85', amount: '2000', solve: 'hours', step: 15}, 'solve, amount and step');
  eq(Object.keys(H.fromQuery('?solve=evil&step=7&cur=$$')), [], 'nonsense ignored');
  eq(Object.keys(H.fromQuery('')), [], 'no link');
  eq(H.toQuery({solve: 'total', rate: '85', time: '8:30', tax: '19', cur: 'EUR', step: 0, client: 'Acme', note: 'secret'}), 'rate=85&hours=8%3A30&tax=19&cur=EUR', 'a link never holds the client or the note');
  eq(H.toQuery({solve: 'rate', rate: '85', amount: '1200', time: '30', cur: 'USD'}), 'solve=rate&amount=1200&hours=30&cur=USD', 'only the fields in use');
  const back = H.fromQuery('?' + H.toQuery({solve: 'total', rate: '92,50', time: '2:15\n1:45', tax: '', cur: 'EUR', step: 15}));
  eq([back.rate, back.time, back.cur, back.step], ['92,50', '2:15\n1:45', 'EUR', 15], 'round trip');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
