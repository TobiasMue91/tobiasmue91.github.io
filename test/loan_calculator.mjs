#!/usr/bin/env node
// Test suite for tools/loan_calculator.html (loan and mortgage calculator).
//
// The page promises a payment that agrees with published figures, a schedule whose lines add up to the cent, and that an
// amount is read the way it was meant or refused, never misread quietly. The arithmetic is the page's DOM-free
// <script id="core">, run here in Node's vm, and is checked against a second one in this file that uses whole numbers only.
//   known     published payments: a US Closing Disclosure sample, textbook tables, a Canadian mortgage (twice a year), an effective rate
//   exact     1,500 random loans against exact fractions (BigInt): the payment is the nearest cent, amount and time invert it
//   schedule  4,000 random loans with and without extra payments: every line adds up, nothing is owed at the end, extras never cost more
//   inverse   the rate found from a payment gives that payment back, in all three conventions
//   edges     0%, one month, 100 years, 100%, one cent, yen, payments that never pay it off
//   typed     both decimal separators, thousands, Swiss, Indian, k and million, lakh, fractions of a percent, "2 years 6 months", junk
//   page      (Chromium, needs `npx http-server -p 8099`) example, all four questions, errors, price and deposit, try and undo, chart,
//             schedule, CSV, link into a second browser with other separators, reload, German and Japanese browsers, phone width, no console errors
//
//   npm run test:loan                          # or: node test/loan_calculator.mjs
//   node test/loan_calculator.mjs known typed  # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const PAGE = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'loan_calculator.html');
const ALL = ['known', 'exact', 'schedule', 'inverse', 'edges', 'typed', 'page'];
const picked = process.argv.slice(2), on = s => (picked.length ? picked : ALL).includes(s) && (console.log(`\n=== ${s} ===`), true);
let passes = 0, failures = 0;
const check = (ok, what, detail = '') => { if (ok) passes++; else if (++failures < 40) console.log(`  FAIL  ${what} ${detail}`); };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `\n          got  ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`);
const ctx = {module: {exports: {}}};
vm.runInNewContext(readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const L = ctx.module.exports;
let seed = 20261223; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pay = (P, r, n, comp = 'm') => L.solve({mode: 'pay', amount: P * 100, rate: r, n, comp});

if (on('known')) {
  // [amount, rate, months, convention, payment]
  for (const [P, r, n, c, want] of [
    [162000, 3.875, 360, 'm', 761.78],      // CFPB sample Closing Disclosure (H-25B)
    [200000, 6, 360, 'm', 1199.10], [100000, 8, 360, 'm', 733.76], [100000, 7, 180, 'm', 898.83], [165000, 4.5, 360, 'm', 836.03],
    [20000, 5, 60, 'm', 377.42], [10000, 12, 12, 'm', 888.49], [1000, 0, 10, 'm', 100],
    [1000000, 8.5, 240, 'm', 8678.23],      // the usual 10 lakh example
    [100000, 6, 300, 's', 639.81]           // Canadian mortgage table: 6.3981 per 1,000
  ]) eq(pay(P, r, n, c).pay / 100, want, `${P} at ${r}% over ${n} (${c})`);
  // an effective 12% must really cost 12% on a loan of one year without payments in between
  check(Math.abs(Math.pow(1 + L.monthly(12, 'y'), 12) - 1.12) < 1e-12, 'effective rate, twelve months');
  check(Math.abs(Math.pow(1 + L.monthly(6, 's'), 12) - 1.0609) < 1e-12, 'twice a year: 6% is 6.09% effective');
}

// P*i/(1-(1+i)^-n) with i = r/1200 as an exact fraction, rounded half up. r in thousandths of a percent.
const exactPay = (P, r, n) => {
  if (!r) return Number((2n * BigInt(P) + BigInt(n)) / (2n * BigInt(n)));
  const d = 1200000n, a = (d + BigInt(r)) ** BigInt(n), b = d ** BigInt(n), num = BigInt(P) * BigInt(r) * a, den = d * (a - b);
  return Number((2n * num + den) / (2n * den));
};
if (on('exact')) for (let k = 0; k < 1500; k++) {
  const P = int(1000, k % 3 ? 5e7 : 5e10), r = int(0, 25000), n = int(1, 480), got = L.payment(P, L.monthly(r / 1000, 'm'), n), want = exactPay(P, r, n);
  if (want <= P * r / 1200000) continue;                // the one case where the page rounds up on purpose
  eq(got, want, `payment ${P} ${r} ${n}`);
  const back = L.borrow(got, L.monthly(r / 1000, 'm'), n);
  check(exactPay(back, r, n) <= got, 'what can be borrowed costs no more than the payment', `${P} ${r} ${n}`);
}

if (on('schedule')) for (let k = 0; k < 4000; k++) {
  const P = int(100, 1e8), r = int(0, 30000) / 1000, n = int(1, 420), x = k % 2 ? {} : {m: int(0, 1) * int(0, 1e5), y: int(0, 1) * int(0, 1e6), o: int(0, 1) * int(0, 2e7), a: int(1, 120)};
  const a = L.solve({mode: 'pay', amount: P, rate: r, n, comp: 'msy'[k % 3], x}); if (a.error) { check(false, 'no answer', JSON.stringify([P, r, n, a])); continue; }
  let left = P, paid = 0, cost = 0, ok = true;
  for (const q of a.s.rows) {
    const i = Math.round(left * a.i + 1e-7); left += i - q.pay - q.ex; paid += q.pay + q.ex; cost += i;
    ok &&= q.int === i && q.left === left && q.own === q.pay + q.ex - i && left >= 0 && q.ex >= 0;
  }
  check(ok && left === 0 && paid === a.s.paid && cost === a.s.interest && paid === P + cost, 'lines add up', JSON.stringify([P, r, n, x]));
  check(a.s.n <= n && a.base.n <= n && a.s.interest <= a.base.interest, 'extras never make it longer or dearer', JSON.stringify([P, r, n, x]));
  if (n > 1 && r < 15 && P > 1e5) check(a.base.n === n && Math.abs(a.base.last - a.pay) <= n * Math.exp(n * a.i), 'the last payment is an ordinary one', JSON.stringify([P, r, n, a.base.last, a.pay]));
}

if (on('inverse')) for (let k = 0; k < 1500; k++) {
  const comp = 'msy'[k % 3], P = int(1e5, 1e8), n = int(6, 420), r = int(10, 30000) / 1000, p = L.payment(P, L.monthly(r, comp), n);
  const a = L.solve({mode: 'rate', amount: P, pay: p, n, comp});
  check(!a.error && L.payment(P, a.i, n) === p && (n < 24 || Math.abs(a.rate - r) < .06), 'rate from payment', JSON.stringify([P, r, n, comp, a.rate]));
  const t = L.solve({mode: 'time', amount: P, pay: p + 1, rate: r, comp});
  if (r < 15) check(!t.error && t.n <= n && t.n >= n - 1 - Math.ceil(n * n / (p / 100)), 'time from payment', JSON.stringify([P, r, n, comp, t.n, t.error]));
}

if (on('edges')) {
  const S = o => L.solve({comp: 'm', ...o});
  eq([pay(1200, 0, 12).pay, pay(1200, 0, 12).s.interest], [10000, 0], 'no interest');
  eq(pay(1000, 12, 1).pay, 101000, 'one month');
  eq(pay(100, 0, 3).s.rows.map(q => q.pay), [3333, 3333, 3334], 'a third of 100');
  for (const [P, r, n] of [[1, 100, 1200], [25000000, 100, 1200], [1, 0, 1200], [100000000000000, 5, 360]]) { const a = S({mode: 'pay', amount: P, rate: r, n}); check(!a.error && a.s.rows.at(-1).left === 0 && a.s.n <= n, `ends: ${P} ${r} ${n}`); }
  eq(S({mode: 'time', amount: 25000000, rate: 5.5, pay: 110000}).error, 'never', 'less than the interest');
  eq(S({mode: 'time', amount: 25000000, rate: 5.5, pay: 114583}).error, 'never', 'exactly the interest');
  eq(S({mode: 'time', amount: 25000000, rate: 5.5, pay: 114584}).error, 'long', 'a cent more');
  check(!S({mode: 'time', amount: 25000000, rate: 5.5, pay: 110000, x: {m: 50000}}).error, 'an extra payment can save it');
  eq(S({mode: 'time', amount: 100000, rate: 5, pay: 900000}).n, 1, 'more than the loan');
  eq(S({mode: 'rate', amount: 2000000, pay: 30000, n: 60}).error, 'short', 'less than the loan comes back');
  eq(S({mode: 'rate', amount: 1200000, pay: 100000, n: 12}).rate, 0, 'exactly the loan is 0%');
  eq(S({mode: 'amount', pay: 1, rate: 100, n: 1}).error, 'none', 'nothing to borrow');
  const one = S({mode: 'pay', amount: 1000000, rate: 5, n: 120, x: {o: 200000, a: 24}}).s.rows;
  eq(one.filter(q => q.ex).map(q => [q.k, q.ex]), [[24, 200000]], 'a single extra comes once, when it was asked for');
}

if (on('typed')) {
  const M = (s, w, sc = 100) => { const r = L.money(s, sc); eq(r.error ? 'ERR' : r.empty ? 'EMPTY' : r.v / sc, w, `money ${JSON.stringify(s)}`); };
  for (const [s, w] of [['250000', 250000], ['250,000', 250000], ['250.000', 250000], ['250 000', 250000], ['250\u00a0000', 250000], ['250\u202f000', 250000], ["250'000", 250000], ['250’000', 250000], ['1.234,56', 1234.56], ['1,234.56', 1234.56],
    ['1 234,56', 1234.56], ['1,250,000', 1250000], ['25,00,000', 2500000], ['25,00,000.50', 2500000.5], ['12,5', 12.5], ['12.50', 12.5], ['.5', .5], ['0.500', .5], ['$250,000', 250000], ['€ 1.500', 1500], ['1.500 €', 1500], ['US$ 5', 5], ['CHF 250000.-', 250000], ['250,000 USD', 250000],
    ['kr 45 000', 45000], ['250k', 250000], ['250 K', 250000], ['1.5m', 1500000], ['1,25 million', 1250000], ['1.250k', 1250], ['25 lakh', 2500000], ['25L', 2500000], ['1.2 crore', 12000000], ['1.2cr', 12000000], ['٢٥٠٠٠٠', 250000], ['２５００００', 250000], [' 7 ', 7],
    ['', 'EMPTY'], ['  ', 'EMPTY'], ['abc', 'ERR'], ['-5', 'ERR'], ['1.2.3', 'ERR'], ['1,2,3', 'ERR'], ['12..5', 'ERR'], ['1.23,456.7', 'ERR'], ['5 apples', 'ERR'], ['1e5', 'ERR'], ['250000-50000', 'ERR'], ['9'.repeat(20), 'ERR'], ['.', 'ERR'], ['%', 'ERR'], ['<b>', 'ERR']]) M(s, w);
  M('250,000', 250000, 1);
  const R = (s, w) => { const r = L.percent(s); eq(r.error ? 'ERR' : r.empty ? 'EMPTY' : r.v, w, `rate ${JSON.stringify(s)}`); };
  for (const [s, w] of [['5.5', 5.5], ['5,5', 5.5], ['5.5%', 5.5], ['5,5 %', 5.5], ['3.875', 3.875], ['3,875', 3.875], ['6 7/8', 6.875], ['6-7/8%', 6.875], ['7/8', .875], ['0', 0], ['4.2 % p.a.', 4.2], ['100', 100], ['101', 'ERR'], ['-1', 'ERR'], ['', 'EMPTY'], ['%', 'ERR'], ['five', 'ERR'], ['1/0', 'ERR'], ['5.5.5', 'ERR']]) R(s, w);
  const T = (s, u, w) => { const r = L.term(s, u); eq(r.error ? 'ERR' : r.empty ? 'EMPTY' : r.v, w, `term ${JSON.stringify(s)} ${u}`); };
  for (const [s, u, w] of [['25', 'y', 300], ['60', 'm', 60], ['2.5', 'y', 30], ['2,5', 'y', 30], ['30 years', 'm', 360], ['30y', 'y', 360], ['60 months', 'y', 60], ['60mo', 'y', 60], ['2 years 6 months', 'm', 30], ['2y6m', 'y', 30], ['2 years and 6 months', 'y', 30], ['10 Jahre', 'y', 120], ['100', 'y', 1200], ['101', 'y', 'ERR'], ['0', 'y', 'ERR'], ['-5', 'y', 'ERR'], ['', 'y', 'EMPTY'], ['soon', 'y', 'ERR'], ['1.5 months', 'y', 2]]) T(s, u, w);
  const t0 = Date.now(); for (const f of [s => L.money(s, 100), L.percent, s => L.term(s, 'y')]) for (const s of ['1,'.repeat(5000), '1 '.repeat(5000), ' '.repeat(1e4) + 'x', '1'.repeat(1e4)]) f(s);
  check(Date.now() - t0 < 1500, 'long junk is quick', `${Date.now() - t0} ms`);
}

if (on('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const URL0 = 'http://localhost:8099/tools/loan_calculator.html', b = await chromium.launch(), errors = [], outside = [];
  const open = async (o = {}, hash = '') => {
    const c = await b.newContext({viewport: {width: 390, height: 780}, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true, ...o}), p = await c.newPage();
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('request', q => /localhost|^data:|^blob:/.test(q.url()) || outside.push(q.url()));
    await p.goto(URL0 + hash, {waitUntil: 'load'}); return p;
  };
  const txt = (p, s) => p.locator(s).innerText(), set = async (p, id, v) => { await p.fill('#' + id, v); await p.locator('#' + id).blur(); };
  const mode = (p, m) => p.locator(`[name=mode][value=${m}]`).check({force: true});
  const jobs = [async () => {
    const p = await open(); eq(await txt(p, '#big'), '$1,580.17', 'the example');
    check(await p.evaluate(() => document.querySelector('#k2').getBoundingClientRect().bottom < 660), 'answer and interest are on a phone’s first screen');
    await set(p, 'amount', '200.000'); eq(await p.inputValue('#amount'), '200,000', 'shown back the way it was read');
    await set(p, 'rate', '6,0'); await set(p, 'term', '360 months'); eq([await txt(p, '#big'), await p.inputValue('#term'), await p.inputValue('#unit')], ['$1,199.10', '360', 'm'], 'awkward input');
    await set(p, 'term', '22 years 4 months'); eq([await p.inputValue('#term'), await p.inputValue('#tm'), await p.inputValue('#unit')], ['22', '4', 'b'], 'years and months'); await set(p, 'tm', '16'); check(/over 23 years 4 months/.test(await txt(p, '#sub')), 'the months box counts', await txt(p, '#sub'));
    await p.selectOption('#unit', 'y'); await set(p, 'term', '30');
    await mode(p, 'time'); check(/^30 years$/.test(await txt(p, '#big')), 'the same loan, asked for its time', await txt(p, '#big'));
    await set(p, 'pay', '900'); eq(await txt(p, '#big'), '–', 'no number where there is none'); check(/interest alone is \$1,000\.00/.test(await txt(p, '#M-pay')), 'and why', await txt(p, '#M-pay')); check(/more than \$1,000\.00 a month/.test(await txt(p, '#sub')) && !await p.isVisible('#copy'), 'what would help', await txt(p, '#sub'));
    await set(p, 'pay', ''); check(/Type the monthly payment/.test(await txt(p, '#sub')), 'empty field', await txt(p, '#sub'));
    await set(p, 'pay', '1500'); await mode(p, 'amount'); check(/^\$250,\d{3}$/.test(await txt(p, '#big')) || /^\$2\d\d,\d{3}$/.test(await txt(p, '#big')), 'what can be borrowed', await txt(p, '#big'));
    await p.reload(); eq(await p.inputValue('#pay'), '1,500', 'still there after a reload');
  }, async () => {
    const p = await open({}, '#mode=rate&cur=USD&amount=20000&pay=399&term=60&unit=m'); eq(await txt(p, '#big'), '7.31%', 'rate behind an offer');
    await mode(p, 'pay'); await p.click('#split'); await set(p, 'price', '350k'); await set(p, 'deposit', '20%'); await set(p, 'rate', '5.5'); await set(p, 'term', '25 years');
    check(/\$280,000/.test(await txt(p, '#sub')), 'price less 20%', await txt(p, '#sub'));
    await set(p, 'deposit', '400000'); check(/covers the price/.test(await txt(p, '#M-deposit')), 'deposit above the price'); await set(p, 'deposit', '100,000'); eq(await txt(p, '#big'), '$1,535.22', 'price and deposit');
    await p.click('#keep'); await set(p, 'rate', '4.5'); check(/145\.64 less a month and \$43,\d{3} less in all/.test(await txt(p, '#beside')), 'two offers side by side', await txt(p, '#beside')); await p.waitForTimeout(700); await p.reload();
    check(/145\.64 less/.test(await txt(p, '#beside')), 'kept over a reload'); await p.click('[data-do=back]'); eq(await txt(p, '#big'), '$1,535.22', 'back to the kept one'); await p.click('[data-do=drop]'); check(!await p.isVisible('#beside'), 'removed');
    const before = await txt(p, '#k2'); await p.locator('[data-if]', {hasText: 'extra a month'}).click(); check(/sooner/.test(await txt(p, '#facts')) && await txt(p, '#k2') !== before, 'trying an extra payment');
    eq(await txt(p, '#big'), '$1,735.22', 'the headline holds the extra payment'); await p.click('#undoP button'); eq(await txt(p, '#k2'), before, 'undo');
    await p.locator('#at').focus(); await p.keyboard.press('End'); check(/nothing is owed/.test(await txt(p, '#read')), 'slider by keyboard');
    await p.locator('#plot').click({position: {x: 2, y: 50}}); check(/After year 1 /.test(await txt(p, '#read')), 'tap on a bar', await txt(p, '#read'));
    await p.click('#tab summary'); await p.waitForSelector('.sched'); eq(await p.locator('.sched tbody tr').count(), 25, 'years'); await p.click('#by'); eq(await p.locator('.sched tbody tr').count(), 300, 'months');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]), csv = readFileSync(await d.path(), 'utf8').trim().split('\r\n'); eq([csv.length, csv[1]], [301, '1,1535.22,1145.83,389.39,0.00,249610.61'], 'CSV');
    await p.click('#link'); const link = await p.evaluate(() => navigator.clipboard.readText()); check(/at=1(&|$)/.test(link), 'the link holds the year', link);
    const q = await open({locale: 'de-DE'}, link.slice(link.indexOf('#'))); check(/1\.535,22/.test(await txt(q, '#big')), 'the link in a German browser', await txt(q, '#big')); eq(await q.inputValue('#price'), '350.000', 'its fields');
  }, async () => {
    const g = await open({locale: 'de-DE'}); check(/1\.535,22\s*€/.test(await txt(g, '#big')), 'German browser: euro and comma', await txt(g, '#big'));
    await set(g, 'amount', '199.999,50'); eq(await g.inputValue('#amount'), '199.999,50', 'cents in German');
    const j = await open({locale: 'ja-JP'}); check(!/[.]/.test(await txt(j, '#big')) && /[¥￥]/.test(await txt(j, '#big')), 'yen without decimals', await txt(j, '#big'));
    for (const h of ['#mode=evil&amount=1', '#mode=pay&cur=<b>&amount=5', '#mode=pay&amount=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E&rate=x&term=', '#mode=%E0%A4%A']) { const p = await open({}, h); check(await p.locator('main img:not(related-pages img)').count() === 0 && (await txt(p, '#what')).length > 0, `damaged link ${h}`); }
  }, async () => {
    for (const [w, h] of [[320, 'mode=pay&cur=USD&amount=250000&rate=5.5&term=25&unit=y&xm=200'], [360, 'mode=pay&cur=IDR&amount=98500000000&rate=11.25&term=30&unit=y'], [390, 'mode=time&cur=INR&amount=35000000&rate=8.5&pay=300000'], [320, 'mode=amount&cur=EUR&pay=1234567&rate=4&term=30&unit=y']]) {
      const p = await open({viewport: {width: w, height: 700}}, '#' + h); const over = await p.evaluate(() => [...document.querySelectorAll('main *')].filter(e => !e.closest('.sr,svg,.scroll,related-pages') && e.getBoundingClientRect().right > innerWidth + .5).map(e => e.id || e.className || e.tagName).slice(0, 4)); eq(over, [], `fits ${w}px: ${h}`);
    }
  }];
  await Promise.all(jobs.map(j => j().catch(e => check(false, 'page run', e.message.slice(0, 300)))));
  eq(errors, [], 'no console errors'); eq(outside, [], 'nothing leaves the site');
  await b.close();
}
console.log(`\n${passes} passed, ${failures} failed`); process.exit(failures ? 1 : 0);
