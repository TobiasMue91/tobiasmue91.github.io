#!/usr/bin/env node
// Test suite for tools/tip_calculator.html (Tip Calculator & Bill Splitter).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises a tip, a total and
// shares a person can hand round without checking: so every expected value below was worked out by
// hand in whole cents (tip = bill x percent, rounded half up to the cent; total = bill + tip; shares
// differ by at most one cent and add up to the total), never read back from the page. Also: what people
// type or paste for money (currency signs and codes, decimal commas, thousands separators either way,
// other digit scripts), the inputs that break tools, the rounding modes, tip before tax, currencies
// without cents, and a property sweep over random bills.
//
//   node test/tip_calculator.mjs                 # everything
//   node test/tip_calculator.mjs parse split     # named suites only
//
// Suites: tip, split, round, tax, parse, edges, currency, sweep.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = process.env.TIP_PAGE || join(HERE, '..', 'tools', 'tip_calculator.html');
const ALL = ['tip', 'split', 'round', 'tax', 'parse', 'edges', 'currency', 'sweep'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const T = ctx.module.exports;
const run = f => T.compute(Object.assign({bill: '', pct: '15', people: '1', round: 'none', taxMode: 'off', tax: '', digits: 2, decimal: '.'}, f));
// [tip, total, shares as [[count, amount], ...]] in minor units
const sum = r => r.ok ? [r.tip, r.total, r.split.shares.map(s => [s.count, s.amount])] : r.errors;

if (suites.includes('tip')) {
  section('tip');
  eq(sum(run({bill: '100', pct: '15'})), [1500, 11500, [[1, 11500]]], '100 at 15 %');
  eq(sum(run({bill: '47.83', pct: '18'})), [861, 5644, [[1, 5644]]], '47.83 at 18 %: 8.6094 -> 8.61');
  eq(sum(run({bill: '84.60', pct: '15'})), [1269, 9729, [[1, 9729]]], 'the example: 84.60 at 15 % -> 12.69');
  eq(sum(run({bill: '10.05', pct: '10'})), [101, 1106, [[1, 1106]]], '10.05 at 10 %: 1.005 rounds half up to 1.01');
  eq(sum(run({bill: '0.10', pct: '15'})), [2, 12, [[1, 12]]], '0.10 at 15 %: 1.5 cents rounds up to 2 (old page: 1)');
  eq(sum(run({bill: '1.005', pct: '100'})), [101, 202, [[1, 202]]], 'bill 1.005 is 1.01, and 100 % of it 1.01');
  eq(sum(run({bill: '50', pct: '12.5'})), [625, 5625, [[1, 5625]]], 'decimal percent 12.5');
  eq(sum(run({bill: '50', pct: '12,5', decimal: ','})), [625, 5625, [[1, 5625]]], 'decimal-comma percent 12,5');
  eq(sum(run({bill: '50', pct: '18%'})), [900, 5900, [[1, 5900]]], 'percent typed with a % sign');
  eq(sum(run({bill: '100', pct: '0'})), [0, 10000, [[1, 10000]]], 'no tip');
  eq(sum(run({bill: '100', pct: ''})), [0, 10000, [[1, 10000]]], 'empty percent is no tip');
  eq(sum(run({bill: '50', pct: '150'})), [7500, 12500, [[1, 12500]]], 'more than 100 % is allowed');
  eq(sum(run({bill: '19.99', pct: '20'})), [400, 2399, [[1, 2399]]], '19.99 at 20 %: 3.998 -> 4.00');
  eq(sum(run({bill: '0.33', pct: '33.333'})), [11, 44, [[1, 44]]], '33.333 % of 0.33 = 10.99989 cents -> 11');
  eq(run({bill: '0.01', pct: '49.999'}).tip, 0, '0.49999 cents rounds down');
  eq(run({bill: '0.01', pct: '50'}).tip, 1, '0.5 cents rounds up');
}

if (suites.includes('split')) {
  section('split');
  eq(sum(run({bill: '47.83', pct: '18', people: '3'})), [861, 5644, [[1, 1882], [2, 1881]]], '56.44 / 3: one pays 18.82, two 18.81 (old page: 3 x 18.81 = 56.43)');
  eq(sum(run({bill: '33.33', pct: '20', people: '7'})), [667, 4000, [[3, 572], [4, 571]]], '40.00 / 7: 3 x 5.72 + 4 x 5.71 (old page: 7 x 5.71 = 39.97)');
  eq(sum(run({bill: '1247.83', pct: '18', people: '7'})), [22461, 147244, [[6, 21035], [1, 21034]]], '1472.44 / 7');
  eq(sum(run({bill: '100', pct: '20', people: '4'})), [2000, 12000, [[4, 3000]]], 'even split');
  eq(sum(run({bill: '0.01', pct: '0', people: '3'})), [0, 1, [[1, 1], [2, 0]]], 'one cent among three');
  eq(sum(run({bill: '20.10', pct: '15', people: '3'})), [302, 2312, [[2, 771], [1, 770]]], '20.10 at 15 % / 3');
  const r = run({bill: '47.83', pct: '18', people: '3'});
  eq([r.tipEach.base, r.tipEach.extra], [287, 0], 'tip per person 8.61 / 3 = 2.87');
  const r2 = run({bill: '1247.83', pct: '18', people: '7'});
  eq([r2.tipEach.base, r2.tipEach.extra], [3208, 5], 'tip per person 224.61 / 7 = 32.08 or 32.09');
  eq(run({bill: '100', people: ''}).people, 1, 'empty people is 1');
  eq(run({bill: '100', people: ' 4 '}).people, 4, 'people with spaces');
  eq(run({bill: '100', people: '1000'}).split.base, 11, '1000 people: 115.00 / 1000');
}

if (suites.includes('round')) {
  section('round');
  // total 56.44 -> whole 57.00: tip 9.17
  eq(sum(run({bill: '47.83', pct: '18', round: 'total'})), [917, 5700, [[1, 5700]]], 'round the total up to 57');
  eq(sum(run({bill: '47.83', pct: '18', people: '3', round: 'total'})), [917, 5700, [[3, 1900]]], 'rounded total 57 / 3 = 19 each');
  eq(sum(run({bill: '47.83', pct: '18', people: '4', round: 'total'})), [917, 5700, [[4, 1425]]], 'rounded total 57 / 4 = 14.25: the total is whole, the shares need not be');
  // shares: 56.44 / 4 = 14.11 -> 15 each, total 60.00
  eq(sum(run({bill: '47.83', pct: '18', people: '4', round: 'each'})), [1217, 6000, [[4, 1500]]], 'round each share up: 4 x 15');
  eq(sum(run({bill: '33.33', pct: '20', people: '7', round: 'each'})), [867, 4200, [[7, 600]]], '40.00 / 7 = 5.714 -> 7 x 6.00, tip 8.67');
  const w = run({bill: '40', pct: '0', people: '4', round: 'each'});
  eq([w.total, w.rounded.by], [4000, 0], 'already whole: nothing added');
  eq(run({bill: '40', pct: '0', round: 'total'}).rounded.by, 0, 'whole total stays');
  const e = run({bill: '47.83', pct: '18', round: 'total'});
  check(Math.abs(e.effectivePct - 917 / 4783 * 100) < 1e-9, 'effective percent after rounding', e.effectivePct);
  eq(run({bill: '0.01', pct: '0', round: 'total'}).total, 100, 'a cent rounds up to a whole unit');
}

if (suites.includes('tax')) {
  section('tax');
  // 108.25 with 8.25 tax: tip 20 % of 100.00
  eq(sum(run({bill: '108.25', pct: '20', taxMode: 'pre', tax: '8.25'})), [2000, 12825, [[1, 12825]]], 'tip before tax');
  eq(sum(run({bill: '108.25', pct: '20', taxMode: 'off', tax: '8.25'})), [2165, 12990, [[1, 12990]]], 'tax ignored while the option is off');
  eq(sum(run({bill: '108.25', pct: '20', taxMode: 'pre', tax: ''})), [2165, 12990, [[1, 12990]]], 'empty tax is none');
  eq(run({bill: '10', taxMode: 'pre', tax: '11'}).errors.tax, 'Tax is more than the whole bill', 'tax above the bill');
  eq(sum(run({bill: '10', pct: '20', taxMode: 'pre', tax: '10'})), [0, 1000, [[1, 1000]]], 'tax equal to the bill: tip on nothing');
  check(!!run({bill: '10', taxMode: 'pre', tax: '-1'}).errors.tax, 'negative tax');
  eq(sum(run({bill: '108,25', pct: '20', taxMode: 'pre', tax: '8,25', decimal: ','})), [2000, 12825, [[1, 12825]]], 'tip before tax with decimal commas');
}

if (suites.includes('parse')) {
  section('parse');
  const v = (s, d) => { const p = T.parseAmount(s, {decimal: d || '.'}); return p.ok ? p.value : p.empty ? 'empty' : 'error'; };
  const cases = [
    ['47.83', 47.83], ['47,83', 47.83], ['$47.83', 47.83], ['47.83 $', 47.83], ['€12,50', 12.5], ['12,50 €', 12.5], ['12.50 USD', 12.5],
    ['EUR 12,50', 12.5], ['£ 9.99', 9.99], ['¥3,480', 3480], ['CHF 1\'234.50', 1234.5], ['1 234,50', 1234.5], ['1 234,50', 1234.5],
    ['1 234.50', 1234.5], ['1,234.56', 1234.56], ['1.234,56', 1234.56], ['1,234,567.89', 1234567.89], ['1.234.567,89', 1234567.89],
    ['1,234', 1234], ['1.234', 1.234], ['12.', 12], ['.5', .5], ['$.99', .99], ['0', 0], ['007', 7], ['  47.83  ', 47.83],
    ['Rs. 450', 450], ['Rs.450', 450], ['12.50 Fr.', 12.5], ['kr 1.234,50', 1234.5], ['１２.５', 12.5], ['٤٧٫٨٣', 47.83], ['४७.८३', 47.83],
    ['', 'empty'], ['   ', 'empty'], ['abc', 'error'], ['12..5', 'error'], ['1,2,3', 'error'], ['1.2.3', 'error'], ['12.3,4', 'error'],
    ['1,23,456', 'error'], ['1e9', 'error'], ['1E3', 'error'], ['$', 'error'], ['12/5', 'error'], ['--5', 'error'], ['5-', 'error'],
  ];
  for (const [s, want] of cases) eq(v(s), want, `parse ${JSON.stringify(s)} (decimal point locale)`);
  const comma = [['1.234', 1234], ['1,234', 1.234], ['12,50', 12.5], ['12.50', 12.5], ['1.234,5', 1234.5]];
  for (const [s, want] of comma) eq(v(s, ','), want, `parse ${JSON.stringify(s)} (decimal comma locale)`);
  eq(v('-5'), -5, 'minus is read, so it can be refused with a reason');
  eq(v('−5'), -5, 'Unicode minus');
}

if (suites.includes('edges')) {
  section('edges');
  eq(run({bill: ''}).empty, true, 'empty bill is the empty state, not an error');
  eq(run({bill: ''}).errors.bill, null, 'empty bill shows no error');
  eq(run({bill: '-50'}).errors.bill, 'The bill can’t be negative', 'negative bill');
  check(!!run({bill: 'abc'}).errors.bill, 'letters only');
  eq(run({bill: '1e9'}).errors.bill, 'Write the number out in full, like 1000000', 'exponent form');
  eq(run({bill: '100', pct: '-10'}).errors.pct, 'A tip can’t be negative', 'negative tip');
  check(!!run({bill: '100', pct: '1001'}).errors.pct, 'tip above 1000 %');
  check(!!run({bill: '100', pct: 'x'}).errors.pct, 'tip not a number');
  eq(run({bill: '100', people: '0'}).errors.people, 'At least 1 person pays', 'zero people');
  check(!!run({bill: '100', people: '-2'}).errors.people, 'negative people');
  check(!!run({bill: '100', people: '2.7'}).errors.people, 'fractional people');
  check(!!run({bill: '100', people: '1001'}).errors.people, 'more than 1000 people');
  eq(sum(run({bill: '0'})), [0, 0, [[1, 0]]], 'zero bill');
  // the largest bill: every figure stays an exact integer number of cents
  const big = run({bill: '999999999999.99', pct: '25', people: '7'});
  // 25 % of 99,999,999,999,999 cents = 24,999,999,999,999.75 -> 25,000,000,000,000
  eq([big.tip, big.total], [25000000000000, 124999999999999], 'largest bill: 25 % of 999,999,999,999.99');
  check(Number.isSafeInteger(big.total) && big.split.base * 7 + big.split.extra === big.total, 'largest bill splits exactly');
  check(!!run({bill: '1000000000000.01'}).errors.bill, 'above the largest bill');
  // currencies without minor units
  eq(sum(run({bill: '3,480', pct: '10', people: '3', digits: 0})), [348, 3828, [[3, 1276]]], 'JPY 3,480 at 10 % / 3');
  eq(sum(run({bill: '3481', pct: '10', people: '3', digits: 0})), [348, 3829, [[1, 1277], [2, 1276]]], 'JPY 3,481: tip 348.1 -> 348');
  eq(sum(run({bill: '1999.6', pct: '0', digits: 0})), [0, 2000, [[1, 2000]]], 'JPY: a typed fraction rounds to the yen');
  eq(sum(run({bill: '3481', pct: '10', people: '3', digits: 0, round: 'total'})), [348, 3829, [[1, 1277], [2, 1276]]], 'JPY: the yen is already the whole unit, so rounding the total adds nothing');
  // three-decimal currencies (KWD, BHD)
  eq(sum(run({bill: '12.345', pct: '10', digits: 3})), [1235, 13580, [[1, 13580]]], 'three decimals: 1.2345 -> 1.235');
}

if (suites.includes('currency')) {
  section('currency');
  const K = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'JPY', 'CNY', 'INR', 'SEK', 'NOK', 'DKK', 'BRL', 'PLN', 'MXN'];
  const d = (s, cur) => T.detectCurrency(s, cur || 'USD', K);
  const cases = [['€ 1.234,50', 'EUR'], ['12,50 €', 'EUR'], ['£9.99', 'GBP'], ['12.50 CHF', 'CHF'], ['Fr. 12.50', 'CHF'], ['EUR 12', 'EUR'],
    ['¥3,480', 'JPY'], ['₹450', 'INR'], ['Rs. 450', 'INR'], ['R$ 45,90', 'BRL'], ['A$30', 'AUD'], ['C$ 30', 'CAD'], ['US$ 30', 'USD'], ['45 zł', 'PLN'],
    ['47.83', null], ['', null], ['12 abc', null], ['XYZ 12', null]];
  for (const [s, want] of cases) eq(d(s, 'GBP'), want, `currency of ${JSON.stringify(s)} (current GBP)`);
  eq(d('$12', 'CAD'), 'CAD', 'a bare $ keeps Canadian dollars');
  eq(d('$12', 'MXN'), 'MXN', 'a bare $ keeps pesos');
  eq(d('$12', 'EUR'), 'USD', 'a bare $ from euros means US dollars');
  eq(d('kr 120', 'NOK'), 'NOK', 'kr keeps Norwegian crowns');
  eq(d('kr 120', 'EUR'), null, 'kr from euros is ambiguous');
  eq(d('¥120', 'CNY'), 'CNY', '¥ keeps yuan');
}

if (suites.includes('sweep')) {
  section('sweep');
  // seeded property sweep: shares add up, differ by one cent at most, tip is the half-up percent
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let bad = 0;
  for (let i = 0; i < 20000; i++) {
    const cents = Math.floor(rnd() * 5000000), pct = [0, 10, 12.5, 15, 18, 20, 22, 25, 33.3][Math.floor(rnd() * 9)], n = 1 + Math.floor(rnd() * 30);
    const mode = ['none', 'total', 'each'][Math.floor(rnd() * 3)];
    const bill = (cents / 100).toFixed(2);
    const r = run({bill, pct: String(pct), people: String(n), round: mode});
    const exactTip = cents * pct / 100; // fine at this size: checks the BigInt path against plain arithmetic
    const wantTip = Math.floor(exactTip + 0.5 + 1e-9);
    const shares = r.split.shares.reduce((a, s) => a + s.count * s.amount, 0);
    const ok = r.ok && shares === r.total && r.split.shares.every(s => s.amount - r.split.base <= 1) && r.total === cents + r.tip &&
      (mode !== 'none' || r.tip === wantTip) &&
      (mode !== 'total' || (r.total % 100 === 0 && r.total - (cents + wantTip) < 100 && r.total >= cents + wantTip)) &&
      (mode !== 'each' || (r.split.extra === 0 && r.split.base % 100 === 0 && r.split.base * n >= cents + wantTip && (r.split.base - 100) * n < cents + wantTip));
    if (!ok && bad++ < 5) console.log('  sweep case', bill, pct, n, mode, JSON.stringify(sum(r)));
  }
  eq(bad, 0, '20,000 random bills: shares add up, one cent apart at most, rounding as promised');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
